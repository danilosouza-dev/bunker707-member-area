import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { actionStubs, createFakeDb } from "./support/admin-action-stubs.mjs";

// A fileira "Lives" da home (docs/30 §1.1) como uma fileira da Vitrine (docs/17, Area de membros): a equipe oculta,
// mostra, move para cima e para baixo e escolhe quem ve, no mesmo lugar das outras fileiras. Escola que ja tinha a
// Vitrine publicada antes de a fileira existir: ela entra ligada e no topo, onde a home sempre mostrou as lives.
// Duas partes: as regras puras do editor (src/server/storefront/model.ts) e o que a home entrega ao aluno
// (getHomePageData em platform-store, com o banco falso de admin-action-stubs e um "next/cache" que memoriza).

const nextCacheSource = `
export function unstable_noStore() {}
export function revalidatePath() {}
export function refresh() {}
export function revalidateTag() {}
export function updateTag() {}
export function unstable_cache(fn) { return (...args) => fn(...args); }
`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/cache") {
      return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(nextCacheSource)}` };
    }

    return nextResolve(specifier, context);
  }
});

const model = await import("../src/server/storefront/model.ts");
const store = await import("../src/server/db/platform-store.ts");

/* ------------------------------------------------------------------------------------------------
 * Arranjo
 * ---------------------------------------------------------------------------------------------- */

function fileira(overrides) {
  return {
    contentSource: "sellable_products",
    id: "showcase",
    isActive: true,
    itemIds: [],
    layout: "vertical",
    order: 0,
    sectionType: "content_carousel",
    title: "Produtos à venda",
    visibility: "all",
    ...overrides
  };
}

const compras = (order, overrides = {}) =>
  fileira({ contentSource: "entitlement_products", id: "my-purchases", order, title: "Minhas compras", visibility: "students", ...overrides });
const venda = (order, overrides = {}) => fileira({ id: "showcase", order, ...overrides });
const lives = (order, overrides = {}) => fileira({ contentSource: "lives", id: "lives", order, title: "Lives", ...overrides });

const contentRows = [
  { bucket: "courses", commerce_scope: "sellable_product", id: "curso-a", image: null, kind: "Curso", listing: "listed", publication_status: "published", sort_order: 1, title: "Curso A" }
];

function vitrine(platformRows = [], livesEnabled) {
  return model.mapStorefrontEditorData({ contentRows, livesEnabled, moduleRows: [], platformRows, settingsRows: [] });
}

const gravada = (sections) => [{ key: "homeSections", updated_at: "2026-11-28T12:00:00.000Z", value: sections }];
const resumo = (sections) => sections.map((section) => `${section.title}${section.isActive ? "" : " (oculta)"}`);

/* ------------------------------------------------------------------------------------------------
 * Vitrine: a fileira na lista da equipe
 * ---------------------------------------------------------------------------------------------- */

test("Vitrine nunca publicada: a fileira Lives abre a ordem padrao, ligada e para todos os alunos", () => {
  const { sections } = vitrine();

  assert.deepEqual(resumo(sections).slice(0, 3), ["Lives", "Continue assistindo", "Minhas compras"]);
  assert.equal(sections[0].contentSource, "lives");
  assert.equal(sections[0].visibility, "all");
  assert.deepEqual(sections.map((section) => section.order), sections.map((_, index) => index), "ordem 0..n sem buracos");
});

test("escola que ja tinha a Vitrine publicada (sem a fileira): Lives entra ligada e no topo, e o resto fica como estava", () => {
  const { sections, sectionsConfigured } = vitrine(gravada([compras(0), venda(1, { isActive: false })]));

  assert.equal(sectionsConfigured, true);
  assert.deepEqual(resumo(sections), ["Lives", "Minhas compras", "Produtos à venda (oculta)"]);
  assert.equal(sections[0].isActive, true, "nada muda sozinho na home: as lives seguem no topo ate a equipe mexer");
});

test("depois que a equipe mexeu, vale o que ela gravou: oculta e la embaixo, sem voltar para o topo nem duplicar", () => {
  const { sections } = vitrine(gravada([compras(0), venda(1), lives(2, { isActive: false, title: "Ao vivo com a gente", visibility: "students" })]));

  assert.deepEqual(resumo(sections), ["Minhas compras", "Produtos à venda", "Ao vivo com a gente (oculta)"]);
  assert.equal(sections.filter(model.isLivesSection).length, 1);
  assert.equal(sections[2].visibility, "students", "o Quem pode ver gravado fica");
});

test("a equipe move a fileira Lives para baixo e para cima como qualquer outra, e oculta e mostra", () => {
  const { sections } = vitrine(gravada([compras(0), venda(1)]));
  const id = sections[0].id;

  const umaAbaixo = model.moveSection(sections, id, 1);
  assert.deepEqual(resumo(umaAbaixo), ["Minhas compras", "Lives", "Produtos à venda"]);

  const noFim = model.moveSectionTo(umaAbaixo, id, 2);
  assert.deepEqual(resumo(noFim), ["Minhas compras", "Produtos à venda", "Lives"]);
  assert.deepEqual(resumo(model.moveSection(noFim, id, -2)), ["Lives", "Minhas compras", "Produtos à venda"]);

  const oculta = noFim.map((section) => (section.id === id ? { ...section, isActive: false } : section));
  assert.equal(model.areSectionsEqual(oculta, noFim), false, "ocultar conta como mudanca a publicar");
  assert.deepEqual(model.findSectionProblems(oculta, new Map()), [], "nada impede publicar");
  assert.deepEqual(model.resolveSectionPreview(oculta[2], []), { kind: "off" });
});

test("a fileira Lives nao tem Excluir nem Duplicar, e Nova fileira nunca a oferece", () => {
  const { sections } = vitrine(gravada([compras(0)]));
  const fileiraDeLives = sections[0];

  assert.equal(model.canDeleteSection(fileiraDeLives), false, "fora da lista ela voltaria para o topo: a equipe oculta");
  assert.equal(model.canDeleteSection(sections[1]), true);
  assert.equal(model.canDuplicateSection(fileiraDeLives), false);

  assert.ok(!model.CREATABLE_AUTOMATIC_SOURCES.some((option) => option.source === "lives"));
  assert.ok(!model.availableAutomaticSources(sections).some((option) => option.source === "lives"));
  // Mesmo sem a fileira na lista (sem o modulo), o rascunho de uma fileira nova nunca nasce como Lives.
  assert.ok(!model.availableAutomaticSources([]).some((option) => option.source === "lives"));
  assert.notEqual(model.emptySectionDraft([]).source, "lives");
});

test("editar a fileira Lives: titulo e Quem pode ver mudam; ela continua Lives, sem subtitulo", () => {
  const { sections } = vitrine(gravada([compras(0)]));
  const fileiraDeLives = sections[0];
  const draft = model.sectionToDraft(fileiraDeLives);

  assert.equal(draft.kind, "automatic");
  assert.equal(draft.source, "lives");
  assert.equal(model.sectionHasSubtitle(draft), false);
  assert.equal(model.sectionHasSubtitle(model.sectionToDraft(sections[1])), true);
  assert.deepEqual(model.validateSectionDraft(draft, { productsById: new Map(), sectionId: fileiraDeLives.id, sections }), {});

  const editada = model.draftToSection(
    { ...draft, subtitle: "nao vale", title: "  Encontros ao vivo  ", visibility: "students" },
    { id: fileiraDeLives.id, isActive: fileiraDeLives.isActive, order: fileiraDeLives.order },
    new Map()
  );
  assert.equal(editada.contentSource, "lives");
  assert.equal(editada.title, "Encontros ao vivo");
  assert.equal(editada.visibility, "students");
  assert.equal(editada.subtitle, undefined);

  // Titulo vazio volta para o nome da fileira.
  assert.equal(model.draftToSection({ ...draft, title: " " }, { id: "lives", isActive: true, order: 0 }, new Map()).title, "Lives");
});

test("na lista e na previa a fileira Lives diz o que e: automatica, e muda para cada aluno", () => {
  const { sections } = vitrine(gravada([compras(0)]));

  assert.equal(model.describeSection(sections[0], new Map()), "Automática · Lives");
  const previa = model.resolveSectionPreview(sections[0], []);
  assert.equal(previa.kind, "per_student");
  assert.match(previa.note, /próxima live ou o replay/);
  assert.match(previa.note, /não aparece/);
});

test("sem o modulo dos Webinarios na licenca a fileira nao existe na Vitrine, gravada ou nao", () => {
  assert.equal(vitrine([], false).livesEnabled, false);
  assert.ok(!vitrine([], false).sections.some(model.isLivesSection), "ordem padrao sem Lives");
  assert.deepEqual(resumo(vitrine(gravada([lives(0), compras(1)]), false).sections), ["Minhas compras"]);
  assert.equal(vitrine().livesEnabled, true, "sem dizer nada, ligado");
});

test("uma fileira antiga que ja usa o id \"lives\" nao impede a entrada: a fileira Lives ganha outro id", () => {
  const sections = model.ensureLivesSection([venda(0, { id: "lives", title: "Fileira antiga" })]);

  assert.deepEqual(resumo(sections), ["Lives", "Fileira antiga"]);
  assert.equal(new Set(sections.map((section) => section.id)).size, 2);
  assert.deepEqual(model.findSectionProblems(sections, new Map()), []);
});

test("o que a Vitrine le de volta do que publicou continua com a fileira Lives (formato gravado)", () => {
  const publicado = JSON.parse(JSON.stringify([compras(0), lives(1, { isActive: false })]));

  assert.deepEqual(resumo(model.normalizeStoredSections(publicado)), ["Minhas compras", "Lives (oculta)"]);
});

/* ------------------------------------------------------------------------------------------------
 * Home do aluno: onde a fileira aparece
 * ---------------------------------------------------------------------------------------------- */

const ALUNA = { app_metadata: {}, email: "aluna@bunker707.test", id: "00000000-0000-4000-8000-000000000081", user_metadata: { full_name: "Aluna Lives" } };
const SEM_COMPRA = { app_metadata: {}, email: "visitante@bunker707.test", id: "00000000-0000-4000-8000-000000000082", user_metadata: {} };

function curso(id, title) {
  return {
    access_model: "closed",
    bucket: "courses",
    commerce_scope: "sellable_product",
    description: `Curso ${title}`,
    eyebrow: "Curso",
    id,
    image: "/hero/bunker-ai-hero.png",
    is_locked: false,
    kind: "Curso",
    lessons_label: "1 aula",
    listing: "listed",
    progress: 0,
    publication_status: "published",
    purchase_label: "Comprar",
    purchase_url: "https://exemplo.test/comprar",
    sort_order: 1,
    status: "Liberado",
    title
  };
}

/** A escola com dois cursos (a aluna comprou um) e a Vitrine como estiver gravada (undefined = nunca publicada). */
function usarEscola(homeSections) {
  actionStubs.db = createFakeDb({
    tables: {
      admin_roles: [],
      content_items: [curso("curso-comprado", "Curso comprado"), curso("curso-a-venda", "Curso à venda")],
      content_page_settings: [],
      course_modules: [],
      entitlements: [{ ends_at: null, starts_at: "2026-01-01T00:00:00.000Z", status: "active", target_id: "curso-comprado", target_type: "standalone_course", user_id: ALUNA.id }],
      lesson_progress: [],
      lessons: [],
      platform_settings: homeSections ? [{ key: "homeSections", updated_at: "2026-11-28T12:00:00.000Z", value: homeSections }] : [],
      profiles: [],
      saved_items: []
    }
  });
}

/** As fileiras da home na ordem em que a pagina desenha; a de lives aparece como "[Lives] titulo". */
async function home(user = ALUNA, modo) {
  const { homeRows } = await store.getHomePageData(modo, user);

  return homeRows.map((row) => (row.variant === "lives" ? `[Lives] ${row.title}` : row.title));
}

test("home com a Vitrine nunca publicada: a fileira Lives vem primeiro, antes das fileiras de produto", async () => {
  usarEscola();
  const fileiras = await home();

  assert.equal(fileiras[0], "[Lives] Lives");
  assert.ok(fileiras.indexOf("Minhas compras") > 0);
});

test("home de escola que publicou a Vitrine antes de a fileira existir: Lives continua no topo, como era", async () => {
  usarEscola([compras(0), venda(1)]);

  assert.deepEqual(await home(), ["[Lives] Lives", "Minhas compras", "Produtos à venda"]);
});

test("a home obedece a ordem que a equipe publicou: Lives no meio, com o titulo que ela deu", async () => {
  usarEscola([compras(0), lives(1, { title: "Encontros ao vivo" }), venda(2)]);
  assert.deepEqual(await home(), ["Minhas compras", "[Lives] Encontros ao vivo", "Produtos à venda"]);

  usarEscola([compras(0), venda(1), lives(2)]);
  assert.deepEqual(await home(), ["Minhas compras", "Produtos à venda", "[Lives] Lives"]);
});

test("fileira Lives oculta sai da home; mostrar de novo traz de volta no mesmo lugar", async () => {
  usarEscola([compras(0), lives(1, { isActive: false }), venda(2)]);
  assert.deepEqual(await home(), ["Minhas compras", "Produtos à venda"]);

  usarEscola([compras(0), lives(1, { isActive: true }), venda(2)]);
  assert.deepEqual(await home(), ["Minhas compras", "[Lives] Lives", "Produtos à venda"]);
});

test("Quem pode ver vale para a fileira Lives como para as outras", async () => {
  usarEscola([lives(0, { visibility: "students" }), venda(1)]);
  assert.deepEqual(await home(ALUNA), ["[Lives] Lives", "Produtos à venda"], "quem ja comprou ve");
  assert.deepEqual(await home(SEM_COMPRA), ["Produtos à venda"], "quem ainda nao comprou nao ve");

  usarEscola([lives(0, { visibility: "non_students" }), venda(1)]);
  assert.deepEqual(await home(ALUNA), ["Produtos à venda"]);
  assert.deepEqual(await home(SEM_COMPRA), ["[Lives] Lives", "Produtos à venda"]);

  // No "ver como" da equipe vale o modo escolhido: o Produtor ve todas as fileiras (para ele nada esta a venda).
  assert.deepEqual(await home(ALUNA, "producer"), ["[Lives] Lives"]);
  assert.deepEqual(await home(ALUNA, "student_without_access"), ["[Lives] Lives", "Produtos à venda"], "a fileira e de quem ainda nao comprou");
});

test("a fileira Lives so marca o lugar: nao leva produto nenhum nem entra nas estruturas do modal", async () => {
  usarEscola([lives(0), venda(1)]);
  const { homeRows, modalStructures } = await store.getHomePageData(undefined, ALUNA);
  const fileiraDeLives = homeRows.find((row) => row.variant === "lives");

  assert.deepEqual(fileiraDeLives.items, []);
  assert.deepEqual(Object.keys(modalStructures).sort(), ["curso-a-venda"]);
});
