// Politica de cache do catalogo (docs/17 §2.3, "Cache do catalogo e a flag global"). Modulo puro para
// que tests/catalog-cache-policy.test.mjs prove a escolha da API sem subir o Next.

/** Tag unica do catalogo publicado (itens, modulos, aulas, settings de pagina, vitrine). */
export const CATALOG_TAG = "catalog";

/** Chave do unstable_cache. Mude o sufixo quando o formato de CatalogSnapshot mudar. */
export const CATALOG_CACHE_KEY = ["catalog-snapshot", "v1"] as const;

/**
 * De onde vem a invalidacao:
 * - "action": Server Action -> updateTag (o produtor le o que acabou de gravar, sem conteudo velho);
 * - "admin-route": rota REST em que uma pessoa da equipe publica pela tela (Vitrine, Marca) ->
 *   revalidateTag(tag, { expire: 0 }): a proxima visita ja le do banco. Com "max", a primeira visita depois de
 *   publicar ainda recebia o que estava antes (o produtor ocultava uma fileira, abria a home e ela continuava la);
 * - "route": job ou webhook, sem ninguem esperando para conferir -> revalidateTag(tag, "max")
 *   (stale-while-revalidate: a proxima visita recebe o que estava e o catalogo se refaz atras).
 * updateTag lanca erro fora de Server Action no Next 16.4, por isso as rotas usam revalidateTag.
 */
export type CatalogInvalidationSource = "action" | "admin-route" | "route";

export type CatalogInvalidationPlan =
  | { api: "updateTag"; tag: typeof CATALOG_TAG }
  | { api: "revalidateTag"; profile: "max" | { expire: 0 }; tag: typeof CATALOG_TAG };

export function planCatalogInvalidation(source: CatalogInvalidationSource): CatalogInvalidationPlan {
  if (source === "action") {
    return { api: "updateTag", tag: CATALOG_TAG };
  }

  if (source === "admin-route") {
    return { api: "revalidateTag", profile: { expire: 0 }, tag: CATALOG_TAG };
  }

  if (source === "route") {
    return { api: "revalidateTag", profile: "max", tag: CATALOG_TAG };
  }

  throw new Error(`Origem de invalidacao do catalogo desconhecida: ${String(source)}`);
}

/**
 * Leitura da area do aluno (platform-store): catalogo publicado e platform_settings, iguais para todos os
 * alunos, em unstable_cache com CATALOG_TAG. Mude o sufixo quando o formato das linhas mudar.
 */
export const MEMBER_CATALOG_CACHE_KEY = ["member-area", "published-rows", "v1"] as const;

/**
 * Rede de seguranca do cache da area do aluno: toda gravacao de catalogo, Vitrine, Destaque ou Marca ja
 * invalida pela tag (pela tela, valendo na visita seguinte); se alguma escapar, o aluno ve a mudanca em ate 60 s.
 */
export const MEMBER_CATALOG_REVALIDATE_SECONDS = 60;
