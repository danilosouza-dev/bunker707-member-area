import { lessonCountLabel, moduleEyebrow } from "./rules";

/**
 * Rotulos contados na hora da leitura, no lugar do texto gravado no banco.
 *
 * content_items.lessons_label, course_modules.meta e course_modules.eyebrow sao texto gravado quando o
 * produto ou o modulo nasce. Quem le com este arquivo nao depende de ninguem lembrar de regravar: a conta
 * sai das aulas e dos modulos que o leitor recebeu (o aluno recebe so o publicado, entao rascunho nao conta).
 */

type ModuleLike = {
  eyebrow: string;
  lessons: readonly unknown[];
  meta: string;
  ownerId?: string;
};

type ItemLike = {
  id: string;
  kind: string;
  lessons?: string;
  parentContentId?: string;
};

/** "Módulo 3", "modulo 03": numero gravado pela posicao. Qualquer outro texto foi escolhido por alguem e fica. */
const NUMBERED_MODULE_EYEBROW = /^m[oó]dulo\s+\d+$/i;

/** Tipos que sao uma coisa so (uma aula, um material): o rotulo gravado nao e uma contagem. */
const KINDS_WITHOUT_LESSONS = new Set(["Aula", "Material"]);

/**
 * "N aulas" pelo que o modulo tem e "Módulo NN" pela posicao dele no produto.
 * Espera os modulos ja na ordem (sort_order), como as consultas entregam.
 */
export function withDerivedModuleLabels<Module extends ModuleLike>(modules: readonly Module[]): Module[] {
  const positions = new Map<string, number>();

  return modules.map((module) => {
    const owner = module.ownerId ?? "";
    const position = (positions.get(owner) ?? 0) + 1;
    positions.set(owner, position);

    const eyebrow = typeof module.eyebrow === "string" && NUMBERED_MODULE_EYEBROW.test(module.eyebrow.trim())
      ? moduleEyebrow(position)
      : module.eyebrow;

    return { ...module, eyebrow, meta: lessonCountLabel(module.lessons.length) };
  });
}

/**
 * Devolve a funcao que diz o "N aulas" de um produto: a soma das aulas dos modulos dele e, na Formacao,
 * tambem das aulas dos cursos incluidos nela (`parentContentId`). `items` traz cada produto uma vez.
 */
export function createLessonsLabelResolver(modules: readonly ModuleLike[], items: readonly ItemLike[]) {
  // Base antiga sem dono nos modulos: todos os modulos valem para todo produto, e a conta por produto
  // nao existe. Fica o texto gravado (mesma excecao de getModulesForContent em platform-store.ts).
  const sharedModules = modules.length > 0 && !modules.some((module) => module.ownerId);
  const ownLessons = new Map<string, number>();

  for (const courseModule of modules) {
    if (courseModule.ownerId) {
      ownLessons.set(courseModule.ownerId, (ownLessons.get(courseModule.ownerId) ?? 0) + courseModule.lessons.length);
    }
  }

  const includedLessons = new Map<string, number>();

  for (const item of items) {
    if (item.parentContentId) {
      includedLessons.set(
        item.parentContentId,
        (includedLessons.get(item.parentContentId) ?? 0) + (ownLessons.get(item.id) ?? 0)
      );
    }
  }

  return (item: ItemLike): string | undefined => {
    if (sharedModules || KINDS_WITHOUT_LESSONS.has(item.kind)) {
      return item.lessons;
    }

    const included = item.kind === "Formacao" ? includedLessons.get(item.id) ?? 0 : 0;

    return lessonCountLabel((ownLessons.get(item.id) ?? 0) + included);
  };
}
