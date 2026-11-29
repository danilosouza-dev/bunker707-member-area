"use server";

// Server Actions do produto (docs/17 §1.6.2, §1.6.3, §1.6.5 e §1.6.6). Toda acao passa por
// runAdminAction (papel + zod + erro como ActionResult), grava so a linha do produto (e a sua linha de
// content_page_settings), confere updated_at quando o contrato pede e invalida o cache do catalogo.

import { normalizeHeroVideoOptions } from "../../lib/hero-video";
import { detectLessonVideo } from "../../lib/video-detect";
import type { ActionResult } from "@/lib/action-result";
import { runAdminAction } from "@/server/actions/run-action";
import { can, isActionScoped } from "@/server/auth/roles";
import { invalidateCatalog } from "@/server/catalog/cache";
import { materializeAllFormations } from "@/server/payments/all-formations";
import { accessTermOfSalesLink, assertSalesLinksAvailable, fetchSalesLinksFor, setSalesLink, setSalesLinkTermForProduct } from "@/server/payments/store";
import { deleteContentItem } from "@/server/db/platform-store";
import { addCreatedCourseToScope, assertCreatorScopeRoom } from "./creator-scope";
import { CatalogFieldError, CatalogNotFoundError, CatalogRuleError } from "./errors";
import { persistProductImage } from "./images";
import {
  PRODUCT_COLUMNS,
  customPurchaseLabelOf,
  productFormatOf,
  productHrefFor,
  type ProductRow,
  type ProductSettings
} from "./mappers";
import {
  PRODUCT_FORMAT_LABELS,
  audienceFromColumns,
  bucketForProduct,
  idPrefixForProduct,
  kindForFormat,
  makeCatalogId,
  publishNoticeRule,
  releasePhraseToRule
} from "./model";
import { evaluateChecklistFor, getPublishChecklist, headerForRow } from "./queries";
import {
  FORMATION_INVALID,
  accessColumnsFor,
  assertCanDeleteProduct,
  assertFormatChange,
  relabelForFormat,
  sortOrderAtEnd,
  sortOrderAtTop
} from "./rules";
import {
  createProductSchema,
  deleteProductSchema,
  productIdInputSchema,
  publishProductSchema,
  renameProductSchema,
  setProductHeroCornersSchema,
  setProductHeroVideoOptionsSchema,
  setProductHeroVideoSchema,
  setProductImageSchema,
  setProductSituationSchema,
  updateProductAccessSchema,
  updateProductDetailsSchema
} from "./schemas";
import {
  catalogDb,
  countActiveAccess,
  failOnError,
  fetchIncludedCourses,
  fetchProductRow,
  fetchProductSettings,
  patchProductSettings,
  requireProductRow,
  updateRowGuarded
} from "./store";
import type {
  CreatedProduct,
  CreateProductInput,
  DeleteProductInput,
  ProductHeroCornersSaved,
  ProductHeroVideoOptionsSaved,
  ProductHeroVideoSaved,
  ProductImageSaved,
  ProductPublished,
  ProductSaved,
  PublishChecklist,
  PublishProductInput,
  RenameProductInput,
  SetProductHeroCornersInput,
  SetProductHeroVideoInput,
  SetProductHeroVideoOptionsInput,
  SetProductImageInput,
  SetProductSituationInput,
  UpdateProductAccessInput,
  UpdateProductDetailsInput
} from "./types";

const PRODUCT_NOT_FOUND = "Não encontramos este produto. Ele pode ter sido excluído.";
/** Quanto a publicacao de uma formacao espera pelos acessos de "todas as formacoes"; o resto fica com o tick. */
const ALL_FORMATIONS_PUBLISH_BUDGET_MS = 4_000;

/** Formatos que aceitam "Como abre" e "Ao clicar quando bloqueado" (mesma regra do legado). */
function supportsPresentationSettings(kind: string) {
  return kind !== "Formacao";
}

/**
 * [catalog.create] Cria em Rascunho e devolve o endereco da aba Conteúdo. Sem "regras de acesso e venda",
 * o produto nasce so para quem tiver acesso, sem link de venda e fora de formacao, e Formação nao e
 * criada (quem cuida de venda ajusta depois). Quem cria so nos proprios cursos ganha o curso novo na lista.
 */
export async function createProduct(input: CreateProductInput): Promise<ActionResult<CreatedProduct>> {
  return runAdminAction("catalog.create", "conteudo", createProductSchema, input, async ({ access, input: requested, user }) => {
    const canSetAccess = can(access, "catalog.access");

    if (!canSetAccess && requested.parentFormationId) {
      throw new CatalogRuleError("Curso dentro de uma formação é com quem cuida de acesso e venda. Crie o curso avulso.");
    }

    if (!canSetAccess && requested.format === "formacao") {
      throw new CatalogFieldError("format", "Formação é com quem cuida de acesso e venda. Escolha outro formato.");
    }

    assertCreatorScopeRoom(access);

    const data = canSetAccess ? requested : { ...requested, audience: "with_access" as const, purchaseUrl: null };
    const db = catalogDb();
    const parent = data.parentFormationId ? await fetchProductRow(data.parentFormationId, db) : null;

    if (data.parentFormationId && (!parent || productFormatOf(parent) !== "formacao")) {
      throw new CatalogRuleError(FORMATION_INVALID);
    }

    const scope = parent ? "included_content" : "sellable_product";
    const id = makeCatalogId(idPrefixForProduct(data.format, scope), data.title);
    const bucket = bucketForProduct(data.format, scope);
    let sortOrder: number;

    if (parent) {
      const { courses } = await fetchIncludedCourses(parent.id, db);
      sortOrder = sortOrderAtEnd(courses.length ? Math.max(...courses.map((course) => course.sort_order)) : null);
    } else {
      const { data: first, error } = await db
        .from("content_items")
        .select("sort_order")
        .eq("bucket", bucket)
        .order("sort_order", { ascending: true })
        .limit(1)
        .maybeSingle();
      failOnError(error, "Ordem do produto novo");
      sortOrder = sortOrderAtTop((first as { sort_order: number } | null)?.sort_order);
    }

    const coverUrl = await persistProductImage("cover", id, data.cover ?? null, "cover");
    const formatLabel = PRODUCT_FORMAT_LABELS[data.format];
    const accessColumns = accessColumnsFor({ audience: data.audience, purchaseUrl: data.purchaseUrl });
    const { error: insertError } = await db.from("content_items").insert({
      ...accessColumns,
      access_label: formatLabel,
      bucket,
      commerce_scope: scope,
      description: data.shortDescription || null,
      eyebrow: formatLabel,
      id,
      image: coverUrl ?? "",
      kind: kindForFormat(data.format),
      lessons_label: "0 aulas",
      max_students: null,
      progress: 0,
      publication_status: "draft",
      purchase_target: "same_tab",
      purchase_url: data.purchaseUrl,
      release_rule: null,
      sort_order: sortOrder,
      title: data.title
    });
    failOnError(insertError, "Criando produto");

    if (parent) {
      const { error } = await db
        .from("content_page_settings")
        .insert({ content_id: id, settings: { parentFormationId: parent.id } });

      if (error) {
        // Sem o vinculo, o curso ficaria solto e invisivel na lista; desfaz a criacao.
        await db.from("content_items").delete().eq("id", id);
        failOnError(error, "Vinculando curso a formacao");
      }
    }

    invalidateCatalog({ from: "action" });
    await addCreatedCourseToScope(access, user.id, id);

    return { href: productHrefFor(id), id };
  }, { target: () => "any" });
}

/** [catalog.write] Nome editavel no cabecalho (autosave com updated_at). */
export async function renameProduct(input: RenameProductInput): Promise<ActionResult<ProductSaved>> {
  return runAdminAction("catalog.write", "conteudo", renameProductSchema, input, async ({ input: data }) => {
    const row = await updateRowGuarded<ProductRow>({
      columns: PRODUCT_COLUMNS,
      expectedUpdatedAt: data.expectedUpdatedAt,
      id: data.id,
      notFoundMessage: PRODUCT_NOT_FOUND,
      patch: { title: data.title },
      table: "content_items"
    });

    invalidateCatalog({ from: "action" });

    return { header: await headerForRow(row) };
  }, { target: (data) => ({ productIds: [data.id] }) });
}

/** [catalog.write] Aba Detalhes. */
export async function updateProductDetails(input: UpdateProductDetailsInput): Promise<ActionResult<ProductSaved>> {
  return runAdminAction("catalog.write", "conteudo", updateProductDetailsSchema, input, async ({ input: data }) => {
    const db = catalogDb();
    const current = await requireProductRow(data.id, db);
    const currentFormat = productFormatOf(current);

    if (!currentFormat) {
      throw new CatalogNotFoundError(PRODUCT_NOT_FOUND);
    }

    const patch: Record<string, unknown> = {};

    if (data.title !== undefined) {
      patch.title = data.title;
    }

    if (data.shortDescription !== undefined) {
      patch.description = data.shortDescription || null;
    }

    if (data.level !== undefined) {
      patch.level_label = data.level?.trim() || null;
    }

    if (data.instructorName !== undefined) {
      const name = data.instructorName?.trim();
      patch.instructor = name ? { ...(current.instructor ?? {}), name } : null;
    }

    let nextKind = current.kind;

    if (data.format !== undefined) {
      const isIncludedCourse = current.commerce_scope === "included_content";
      const changes = assertFormatChange({
        activeAccessCount: data.format === currentFormat ? 0 : await countActiveAccess(current.id, db),
        current: currentFormat,
        isIncludedCourse,
        next: data.format
      });

      if (changes) {
        nextKind = kindForFormat(data.format);
        patch.kind = nextKind;
        patch.bucket = bucketForProduct(data.format, isIncludedCourse ? "included_content" : "sellable_product");
        patch.eyebrow = relabelForFormat(current.eyebrow, currentFormat, current.kind, data.format);
        patch.access_label = relabelForFormat(current.access_label, currentFormat, current.kind, data.format);
      }
    }

    const row = await updateRowGuarded<ProductRow>({
      columns: PRODUCT_COLUMNS,
      db,
      expectedUpdatedAt: data.expectedUpdatedAt,
      id: data.id,
      notFoundMessage: PRODUCT_NOT_FOUND,
      patch,
      table: "content_items"
    });

    if (nextKind !== current.kind) {
      const { error } = await db.from("course_modules").update({ owner_kind: nextKind }).eq("owner_id", row.id);
      failOnError(error, "Atualizando formato nos modulos");
    }

    const presentation = supportsPresentationSettings(row.kind);

    if (
      data.accent !== undefined ||
      (presentation && (data.coursePresentationMode !== undefined || data.lockedActionMode !== undefined))
    ) {
      const set: ProductSettings = {};

      if (data.accent !== undefined) {
        set.accent = data.accent;
      }

      if (presentation && data.coursePresentationMode !== undefined) {
        set.coursePresentationMode = data.coursePresentationMode;
      }

      if (presentation && data.lockedActionMode !== undefined) {
        set.lockedActionMode = data.lockedActionMode;
      }

      await patchProductSettings(row.id, { set }, db);
    }

    invalidateCatalog({ from: "action" });

    return { header: await headerForRow(row) };
  }, { target: (data) => ({ productIds: [data.id] }) });
}

/** [catalog.access] Aba Acesso e venda. */
export async function updateProductAccess(input: UpdateProductAccessInput): Promise<ActionResult<ProductSaved>> {
  return runAdminAction("catalog.access", "conteudo", updateProductAccessSchema, input, async ({ input: data, user }) => {
    const db = catalogDb();
    const current = await requireProductRow(data.id, db);

    // Codigo da Hotmart ou da Ticto ja usado por outro alvo: recusa ANTES de gravar a linha do produto
    // (senao o resto do formulario ficaria gravado e o proximo Salvar cairia em "versao velha").
    await assertSalesLinksAvailable(db, { codes: { hotmart: data.hotmartProductId, ticto: data.tictoProductId }, productId: data.id });

    const audience = data.audience ?? audienceFromColumns({ accessModel: current.access_model, listing: current.listing });
    const purchaseUrl = data.purchaseUrl !== undefined ? data.purchaseUrl : current.purchase_url?.trim() || null;
    const purchaseLabel = data.purchaseLabel !== undefined
      ? data.purchaseLabel?.trim() || null
      : customPurchaseLabelOf(current.purchase_label);
    const patch: Record<string, unknown> = {
      ...accessColumnsFor({ audience, purchaseLabel, purchaseUrl }),
      purchase_url: purchaseUrl
    };

    if (data.purchaseTarget !== undefined) {
      patch.purchase_target = data.purchaseTarget;
    }

    if (data.maxStudents !== undefined) {
      patch.max_students = data.maxStudents ?? null;
    }

    if (data.release !== undefined) {
      patch.release_rule = releasePhraseToRule(data.release);
    }

    const row = await updateRowGuarded<ProductRow>({
      columns: PRODUCT_COLUMNS,
      db,
      expectedUpdatedAt: data.expectedUpdatedAt,
      id: data.id,
      notFoundMessage: PRODUCT_NOT_FOUND,
      patch,
      table: "content_items"
    });

    // Codigo na Hotmart e na Ticto (sales_product_links): depois da linha do produto, para uma versao
    // velha (409) nao trocar a ligacao. Codigo repetido vira erro do campo da plataforma.
    // O prazo de quem compra o produto sozinho mora no codigo de venda. Codigo novo nasce com o prazo
    // escolhido agora ou, sem mudanca no campo, com o prazo que o outro codigo do produto ja tem.
    const codeChanged = data.hotmartProductId !== undefined || data.tictoProductId !== undefined;
    const saleAccessTerm =
      data.saleAccessTerm !== undefined
        ? data.saleAccessTerm
        : codeChanged
          ? ((await fetchSalesLinksFor(db, { productIds: [data.id] })).map(accessTermOfSalesLink).find((term) => term !== null) ?? null)
          : null;

    if (data.hotmartProductId !== undefined) {
      await setSalesLink(db, { accessTerm: saleAccessTerm, createdBy: user.id, externalProductId: data.hotmartProductId, productId: data.id, provider: "hotmart" });
    }

    if (data.tictoProductId !== undefined) {
      await setSalesLink(db, { accessTerm: saleAccessTerm, createdBy: user.id, externalProductId: data.tictoProductId, productId: data.id, provider: "ticto" });
    }

    // Um prazo so por produto: vale para os dois codigos (o que nao mudou nesta gravacao tambem).
    if (data.saleAccessTerm !== undefined) {
      await setSalesLinkTermForProduct(db, data.id, data.saleAccessTerm);
    }

    invalidateCatalog({ from: "action" });

    return { header: await headerForRow(row) };
  });
}

/** [catalog.write] Cantos do banner da pagina do produto: como a area ("inherit", nao gravado), arredondados ou retos. */
export async function setProductHeroCorners(input: SetProductHeroCornersInput): Promise<ActionResult<ProductHeroCornersSaved>> {
  return runAdminAction("catalog.write", "conteudo", setProductHeroCornersSchema, input, async ({ input: data }) => {
    const db = catalogDb();
    await requireProductRow(data.id, db);
    const settings = await fetchProductSettings(data.id, db);
    const currentHero = settings.hero && typeof settings.hero === "object" && !Array.isArray(settings.hero)
      ? (settings.hero as Record<string, unknown>)
      : {};
    // So a chave corners muda; imagem, textos e visibilidade do banner ficam como estao.
    const rest = Object.fromEntries(Object.entries(currentHero).filter(([key]) => key !== "corners"));
    const nextHero = data.corners === "inherit" ? rest : { ...rest, corners: data.corners };

    if (Object.keys(nextHero).length === 0) {
      await patchProductSettings(data.id, { unset: ["hero"] }, db);
    } else {
      await patchProductSettings(data.id, { set: { hero: nextHero } }, db);
    }

    // A linha do produto e tocada para o updated_at novo voltar a tela (o proximo "Salvar" confere contra ele).
    const row = await updateRowGuarded<{ updated_at: string }>({
      columns: "id,updated_at",
      db,
      id: data.id,
      notFoundMessage: PRODUCT_NOT_FOUND,
      patch: {},
      table: "content_items"
    });

    invalidateCatalog({ from: "action" });

    return { corners: data.corners, updatedAt: row.updated_at };
  }, { target: (data) => ({ productIds: [data.id] }) });
}

// Textos do banner da pagina do produto nascem escondidos quando a midia e gravada pelo admin novo.
const HIDDEN_HERO_TEXTS = { badge: false, cta: false, description: false, title: false };
/** Chaves de midia do hero; o resto (cantos, textos, visibilidade, opcoes do video) e preservado. */
const HERO_MEDIA_KEYS = ["mediaSrc", "mediaType", "poster", "youtubeId"];

function heroRecordOf(settings: { hero?: unknown }): Record<string, unknown> {
  return settings.hero && typeof settings.hero === "object" && !Array.isArray(settings.hero)
    ? (settings.hero as Record<string, unknown>)
    : {};
}

function heroVisibilityOf(hero: Record<string, unknown>): Record<string, unknown> {
  return hero.visibility && typeof hero.visibility === "object" ? (hero.visibility as Record<string, unknown>) : {};
}

function heroHasVideo(hero: Record<string, unknown>) {
  return hero.mediaType === "video" && typeof hero.mediaSrc === "string" && hero.mediaSrc.trim() !== "";
}

/** Imagem de destaque ja gravada: a imagem do banner ou, com video, a capa (poster); null sem imagem. */
function heroImageOf(hero: Record<string, unknown>) {
  const source = hero.mediaType === "video" ? hero.poster : hero.mediaSrc;

  return typeof source === "string" && source.trim() ? source.trim() : null;
}

/** Sem midia, a visibilidade padrao (tudo escondido) nao precisa ficar gravada sozinha. */
function withoutDefaultVisibility(hero: Record<string, unknown>) {
  const onlyDefaults = Object.values(heroVisibilityOf(hero)).every((value) => value === false);

  return onlyDefaults ? Object.fromEntries(Object.entries(hero).filter(([key]) => key !== "visibility")) : hero;
}

/** Grava a chave hero inteira; vazia, apaga a chave (cantos e textos so somem quando nao sobra nada). */
async function patchHeroSettings(id: string, hero: Record<string, unknown>, db: Parameters<typeof patchProductSettings>[2]) {
  if (Object.keys(hero).length === 0) {
    await patchProductSettings(id, { unset: ["hero"] }, db);
  } else {
    await patchProductSettings(id, { set: { hero } }, db);
  }
}

/**
 * [catalog.write] Video de destaque do produto: link do YouTube ou arquivo direto https (.mp4, .webm ou .mov).
 * Toca no topo do modal da home e no banner da pagina do produto conforme as opcoes (setProductHeroVideoOptions);
 * a imagem de destaque vira a capa (poster). null remove o video (e as opcoes) e a capa volta a ser a imagem.
 */
export async function setProductHeroVideo(input: SetProductHeroVideoInput): Promise<ActionResult<ProductHeroVideoSaved>> {
  return runAdminAction("catalog.write", "conteudo", setProductHeroVideoSchema, input, async ({ input: data }) => {
    const db = catalogDb();
    await requireProductRow(data.id, db);
    const currentHero = heroRecordOf(await fetchProductSettings(data.id, db));
    const image = heroImageOf(currentHero);
    const detected = data.videoUrl ? detectLessonVideo(data.videoUrl) : null;
    const youtubeId = detected?.ok && detected.provider === "youtube" ? detected.config.assetId ?? null : null;
    const videoUrl = data.videoUrl ? (youtubeId ? `https://www.youtube.com/watch?v=${youtubeId}` : data.videoUrl) : null;
    const rest = Object.fromEntries(Object.entries(currentHero).filter(([key]) => !HERO_MEDIA_KEYS.includes(key)));
    const restWithoutOptions = Object.fromEntries(Object.entries(rest).filter(([key]) => key !== "videoOptions"));
    const nextHero: Record<string, unknown> = videoUrl
      ? {
        ...rest,
        mediaSrc: videoUrl,
        mediaType: "video",
        ...(youtubeId ? { youtubeId } : {}),
        ...(image ? { poster: image } : {}),
        visibility: { ...HIDDEN_HERO_TEXTS, ...heroVisibilityOf(currentHero) }
      }
      : image
        ? { ...restWithoutOptions, mediaSrc: image, mediaType: "image" }
        : withoutDefaultVisibility(restWithoutOptions);

    await patchHeroSettings(data.id, nextHero, db);

    const row = await updateRowGuarded<{ updated_at: string }>({
      columns: "id,updated_at",
      db,
      id: data.id,
      notFoundMessage: PRODUCT_NOT_FOUND,
      patch: {},
      table: "content_items"
    });

    invalidateCatalog({ from: "action" });

    return { updatedAt: row.updated_at, videoKind: videoUrl ? (youtubeId ? "youtube" : "file") : null, videoUrl };
  }, { target: (data) => ({ productIds: [data.id] }) });
}

/** [catalog.write] Opcoes do video de destaque (tocar sozinho, repetir, botoes, recorte do YouTube). */
export async function setProductHeroVideoOptions(input: SetProductHeroVideoOptionsInput): Promise<ActionResult<ProductHeroVideoOptionsSaved>> {
  return runAdminAction("catalog.write", "conteudo", setProductHeroVideoOptionsSchema, input, async ({ input: data }) => {
    const db = catalogDb();
    await requireProductRow(data.id, db);
    const currentHero = heroRecordOf(await fetchProductSettings(data.id, db));
    const options = normalizeHeroVideoOptions(data.options);

    await patchHeroSettings(data.id, { ...currentHero, videoOptions: options }, db);

    const row = await updateRowGuarded<{ updated_at: string }>({
      columns: "id,updated_at",
      db,
      id: data.id,
      notFoundMessage: PRODUCT_NOT_FOUND,
      patch: {},
      table: "content_items"
    });

    invalidateCatalog({ from: "action" });

    return { options, updatedAt: row.updated_at };
  }, { target: (data) => ({ productIds: [data.id] }) });
}

/** [catalog.write] Capa (ate 720×1080) ou hero (1920×720) recortados no cliente em WebP; null remove. */
export async function setProductImage(input: SetProductImageInput): Promise<ActionResult<ProductImageSaved>> {
  return runAdminAction("catalog.write", "conteudo", setProductImageSchema, input, async ({ input: data }) => {
    const db = catalogDb();
    await requireProductRow(data.id, db);
    const url = await persistProductImage(data.slot, data.id, data.image, "image");

    if (data.slot === "hero") {
      const currentHero = heroRecordOf(await fetchProductSettings(data.id, db));
      const keepsVideo = heroHasVideo(currentHero);

      if (!url) {
        // Tirar a imagem nao apaga o video de destaque (so a capa sai) nem os cantos e textos do banner.
        const heroRest = Object.fromEntries(
          Object.entries(currentHero).filter(([key]) => key !== "poster" && (keepsVideo || !HERO_MEDIA_KEYS.includes(key)))
        );

        await patchHeroSettings(data.id, keepsVideo ? heroRest : withoutDefaultVisibility(heroRest), db);
      } else {
        // So a chave hero e regravada; o que mais houver nela (textos, visibilidade) e mantido.
        // Com video de destaque, a imagem vira a capa (poster) e o video continua.
        await patchProductSettings(data.id, {
          set: {
            hero: keepsVideo
              ? { ...currentHero, poster: url }
              : { ...currentHero, mediaSrc: url, mediaType: "image", visibility: { ...HIDDEN_HERO_TEXTS, ...heroVisibilityOf(currentHero) } }
          }
        }, db);
      }
    }

    // A capa mora na linha do produto; o hero, nas configuracoes. Nos dois casos a linha do produto e
    // tocada para o updated_at novo voltar a tela (o proximo "Salvar" confere contra ele).
    const row = await updateRowGuarded<{ updated_at: string }>({
      columns: "id,updated_at",
      db,
      id: data.id,
      notFoundMessage: PRODUCT_NOT_FOUND,
      patch: data.slot === "cover" ? { image: url ?? "" } : {},
      table: "content_items"
    });

    invalidateCatalog({ from: "action" });

    return { slot: data.slot, updatedAt: row.updated_at, url };
  }, { target: (data) => ({ productIds: [data.id] }) });
}

/** [catalog.publish] Checklist atual, para o dialogo "Publicar" (leitura sob demanda). */
export async function loadPublishChecklist(input: { id: string }): Promise<ActionResult<PublishChecklist>> {
  return runAdminAction("catalog.publish", "leitura", productIdInputSchema, input, async ({ input: data }) => {
    const checklist = await getPublishChecklist(data.id);

    if (!checklist) {
      throw new CatalogNotFoundError(PRODUCT_NOT_FOUND);
    }

    return checklist;
  }, { target: (data) => ({ productIds: [data.id] }) });
}

/** [catalog.publish] Reavalia o checklist no servidor; com bloqueio devolve published: false. */
export async function publishProduct(input: PublishProductInput): Promise<ActionResult<ProductPublished>> {
  return runAdminAction("catalog.publish", "conteudo", publishProductSchema, input, async ({ access, input: data }) => {
    const db = catalogDb();
    const current = await requireProductRow(data.id, db);
    let checklist = await evaluateChecklistFor(current);

    if (!checklist) {
      throw new CatalogNotFoundError(PRODUCT_NOT_FOUND);
    }

    // "Publicar sem aulas, com um aviso": o aviso vira a liberação "sem data" do produto, na mesma gravação.
    const noticeRule = publishNoticeRule({ checklist, notice: data.notice });

    if (noticeRule) {
      // A liberação do produto e da aba Acesso e venda: quem so publica nao muda essa regra.
      if (!can(access, "catalog.access")) {
        throw new CatalogRuleError("Publicar sem aulas muda a liberação do produto. Peça a quem cuida de acesso e venda.");
      }

      checklist = (await evaluateChecklistFor({ ...current, release_rule: noticeRule })) ?? checklist;
    }

    if (!checklist.canPublish) {
      return { checklist, header: await headerForRow(current), published: false };
    }

    // O aluno so acessa curso incluido publicado: publicar a formacao publica junto os cursos em rascunho.
    const draftIds =
      productFormatOf(current) === "formacao"
        ? (await fetchIncludedCourses(current.id, db)).courses.filter((course) => course.publication_status === "draft").map((course) => course.id)
        : [];

    // Quem publica so nos proprios cursos nao publica, junto com a formacao, curso de fora da lista.
    if (isActionScoped(access, "catalog.publish") && draftIds.some((id) => !access.courseIds.includes(id))) {
      throw new CatalogRuleError("Esta formação tem cursos em rascunho fora da sua lista. Peça a quem cuida de acesso e venda para publicar.");
    }

    const row = await updateRowGuarded<ProductRow>({
      columns: PRODUCT_COLUMNS,
      db,
      expectedUpdatedAt: data.expectedUpdatedAt,
      id: data.id,
      notFoundMessage: PRODUCT_NOT_FOUND,
      patch: { publication_status: "published", ...(noticeRule ? { release_rule: noticeRule } : {}) },
      table: "content_items"
    });

    if (draftIds.length > 0) {
      const { error } = await db.from("content_items").update({ publication_status: "published" }).in("id", draftIds);
      failOnError(error, "Publicando cursos da formacao");
    }

    // Formacao publicada: entra sozinha para quem comprou "todas as formacoes" e ainda tem o acesso valendo, com o
    // mesmo termino (docs/05). Ate alguns segundos aqui; o que sobrar (e qualquer falha) fica com a tarefa do tick
    // `todas-as-formacoes`. Nunca derruba a publicacao.
    if (productFormatOf(current) === "formacao") {
      try {
        await materializeAllFormations(db, { budgetMs: ALL_FORMATIONS_PUBLISH_BUDGET_MS, formationIds: [row.id] });
      } catch (error) {
        console.error(`[catalogo] todas as formacoes: a formacao ${row.id} fica para a tarefa do tick: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    invalidateCatalog({ from: "action" });

    return { checklist, header: await headerForRow(row), published: true };
  }, { target: (data) => ({ productIds: [data.id] }) });
}

/** [catalog.publish] Voltar para Rascunho ou Arquivar. */
export async function setProductSituation(input: SetProductSituationInput): Promise<ActionResult<ProductSaved>> {
  return runAdminAction("catalog.publish", "dever_legal", setProductSituationSchema, input, async ({ input: data }) => {
    const row = await updateRowGuarded<ProductRow>({
      columns: PRODUCT_COLUMNS,
      expectedUpdatedAt: data.expectedUpdatedAt,
      id: data.id,
      notFoundMessage: PRODUCT_NOT_FOUND,
      patch: { publication_status: data.situation },
      table: "content_items"
    });

    invalidateCatalog({ from: "action" });

    return { header: await headerForRow(row) };
  }, { target: (data) => ({ productIds: [data.id] }) });
}

/** [catalog.delete] Exclui de verdade (revoga acessos ligados); exige digitar o nome. */
export async function deleteProduct(input: DeleteProductInput): Promise<ActionResult<{ id: string }>> {
  return runAdminAction("catalog.delete", "dever_legal", deleteProductSchema, input, async ({ input: data }) => {
    const row = await requireProductRow(data.id);
    const format = productFormatOf(row);

    if (!format) {
      throw new CatalogNotFoundError(PRODUCT_NOT_FOUND);
    }

    const includedCourses = format === "formacao" ? (await fetchIncludedCourses(row.id)).courses.length : 0;

    assertCanDeleteProduct({ confirmTitle: data.confirmTitle, format, includedCourses, title: row.title });

    // Reaproveita a exclusao do legado: apaga o produto (modulos e aulas em cascata), favoritos e
    // matriculas dele, revoga os acessos ativos e remove pacotes que ficariam vazios.
    await deleteContentItem(row.id);

    invalidateCatalog({ from: "action" });

    return { id: row.id };
  });
}
