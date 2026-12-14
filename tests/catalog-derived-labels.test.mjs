import assert from "node:assert/strict";
import test from "node:test";
import "./support/resolve-extensionless-ts.mjs";

// "N aulas" e "Módulo NN" contados na hora da leitura (src/server/catalog/derived-labels.ts). O texto
// gravado no banco (content_items.lessons_label, course_modules.meta e eyebrow) nasce com o produto ou com
// o modulo e ficava velho: produto montado a mao mostrava "0 aulas" para sempre no cartao.

const labels = await import("../src/server/catalog/derived-labels.ts");

const aulas = (count) => Array.from({ length: count }, (_, index) => ({ id: `aula-${index}` }));
const modulo = (id, ownerId, count, extra = {}) => ({
  eyebrow: "Módulo 01",
  id,
  lessons: aulas(count),
  meta: "0 aulas",
  ownerId,
  ...extra
});

test("modulo: a contagem sai das aulas que ele tem, nao do texto gravado", () => {
  const [vazio, uma, varias] = labels.withDerivedModuleLabels([
    modulo("m1", "curso", 0, { meta: "7 aulas" }),
    modulo("m2", "curso", 1),
    modulo("m3", "curso", 12, { meta: "1 aula" })
  ]);

  assert.equal(vazio.meta, "0 aulas");
  assert.equal(uma.meta, "1 aula");
  assert.equal(varias.meta, "12 aulas");
});

test("modulo: o numero acompanha a posicao no produto, mesmo depois de reordenar ou excluir", () => {
  // O terceiro modulo foi arrastado para o comeco e o segundo foi excluido: o banco ainda guarda 03 e 01.
  const derived = labels.withDerivedModuleLabels([
    modulo("m3", "curso-a", 1, { eyebrow: "Módulo 03" }),
    modulo("m1", "curso-a", 1, { eyebrow: "Módulo 01" }),
    modulo("b1", "curso-b", 1, { eyebrow: "modulo 5" })
  ]);

  assert.deepEqual(derived.map((item) => item.eyebrow), ["Módulo 01", "Módulo 02", "Módulo 01"], "cada produto conta do 1");
});

test("modulo: texto escolhido por alguem no lugar do numero fica como esta", () => {
  const [bonus, numerado] = labels.withDerivedModuleLabels([
    modulo("m1", "curso", 1, { eyebrow: "Bônus" }),
    modulo("m2", "curso", 1, { eyebrow: "Módulo 09" })
  ]);

  assert.equal(bonus.eyebrow, "Bônus");
  assert.equal(numerado.eyebrow, "Módulo 02", "a posicao conta o modulo de bonus");
});

test("produto: soma as aulas dos modulos dele e ignora o texto gravado na criacao", () => {
  const modules = [modulo("m1", "curso-a", 2), modulo("m2", "curso-a", 3), modulo("m3", "curso-b", 1)];
  const cursoA = { id: "curso-a", kind: "Curso", lessons: "0 aulas" };
  const cursoB = { id: "curso-b", kind: "Bootcamp", lessons: "0 aulas" };
  const semAulas = { id: "curso-c", kind: "Curso", lessons: "40 aulas" };
  const labelOf = labels.createLessonsLabelResolver(modules, [cursoA, cursoB, semAulas]);

  assert.equal(labelOf(cursoA), "5 aulas");
  assert.equal(labelOf(cursoB), "1 aula");
  assert.equal(labelOf(semAulas), "0 aulas", "sem aula publicada, o numero velho nao sobra");
});

test("formacao: soma as aulas dos cursos incluidos nela", () => {
  const modules = [modulo("m1", "curso-1", 4), modulo("m2", "curso-2", 6), modulo("m3", "curso-solto", 9)];
  const formacao = { id: "formacao", kind: "Formacao", lessons: "0 aulas" };
  const curso1 = { id: "curso-1", kind: "Curso", lessons: "0 aulas", parentContentId: "formacao" };
  const curso2 = { id: "curso-2", kind: "Curso", lessons: "0 aulas", parentContentId: "formacao" };
  const solto = { id: "curso-solto", kind: "Curso", lessons: "0 aulas" };
  const labelOf = labels.createLessonsLabelResolver(modules, [formacao, curso1, curso2, solto]);

  assert.equal(labelOf(formacao), "10 aulas");
  assert.equal(labelOf(curso1), "4 aulas", "o cartao do curso dentro da formacao mostra as aulas dele");
  assert.equal(labelOf(solto), "9 aulas");
});

test("aula e material avulsos nao sao contagem: o texto gravado fica", () => {
  const labelOf = labels.createLessonsLabelResolver([modulo("m1", "curso", 2)], []);

  assert.equal(labelOf({ id: "aula-solta", kind: "Aula", lessons: "12 min" }), "12 min");
  assert.equal(labelOf({ id: "pdf", kind: "Material" }), undefined);
});

test("base antiga com modulos sem dono: nao ha conta por produto, vale o texto gravado", () => {
  const labelOf = labels.createLessonsLabelResolver([modulo("m1", undefined, 3)], []);

  assert.equal(labelOf({ id: "curso", kind: "Curso", lessons: "8 aulas" }), "8 aulas");
});
