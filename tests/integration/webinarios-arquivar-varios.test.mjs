import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { actAs } from "../support/integration-hooks.mjs";
import { createLocalAdminClient, unwrap } from "../support/local-db.mjs";
import { limparWebinarios, seedEscolaDeTeste, seedWebinarioDeTeste, usuarioDeTeste, WEBINARIO_DE_TESTE } from "../fixtures/escola-de-teste.mjs";

// Arquivar e Desarquivar varios de uma vez (a selecao da lista; pedido do produtor de 28/11/2026), contra o Supabase
// local: cada webinario passa pelas regras do de um so (o agendado nao se arquiva, o que nao existe fica de fora, a
// versao que mudou em outra tela volta 409), o que nao pode fica na lista de falhas com o motivo e nao para os outros,
// o repetido conta uma vez, cada um ganha a sua linha de auditoria, e quem nao publica recebe 403.

const db = createLocalAdminClient();
const contas = await seedEscolaDeTeste(db);
const actions = await import("../../src/server/webinars/actions.ts");

const produtor = usuarioDeTeste(contas.produtor);
const analista = usuarioDeTeste(contas.analista);
const webinarId = WEBINARIO_DE_TESTE.id;
const sessaoId = WEBINARIO_DE_TESTE.sessaoId;
const inexistente = randomUUID();

function ok(result) {
  assert.equal(result.ok, true, result.ok ? "" : `${result.status}: ${result.error}`);
  return result.data;
}

async function linha() {
  return unwrap(await db.from("webinars").select("status, updated_at").eq("id", webinarId).single(), "Lendo o webinario");
}

before(async () => {
  await limparWebinarios(db);
  await seedWebinarioDeTeste(db);
});

after(async () => {
  actAs(null);
  await limparWebinarios(db);
});

test("1. o agendado e o que nao existe ficam de fora com o motivo; quem nao publica recebe 403", async () => {
  actAs(produtor);
  const rodada = ok(await actions.archiveWebinars({ items: [{ id: webinarId }, { id: inexistente }] }));
  assert.deepEqual(rodada.done, []);
  assert.deepEqual(
    rodada.failed.map((item) => [item.id, item.status]),
    [
      [webinarId, 409],
      [inexistente, 404]
    ]
  );
  assert.match(rodada.failed[0].error, /encerrado ou cancelado/);
  assert.equal((await linha()).status, "published");

  actAs(analista);
  const semPublicar = await actions.archiveWebinars({ items: [{ id: webinarId }] });
  assert.deepEqual([semPublicar.ok, semPublicar.status], [false, 403]);

  actAs(produtor);
  const vazio = await actions.archiveWebinars({ items: [] });
  assert.deepEqual([vazio.ok, vazio.status], [false, 400], "sem nenhum, a entrada e recusada");
});

test("2. o encerrado se arquiva junto com o que falha; o repetido conta uma vez; a auditoria marca o lote", async () => {
  const fim = new Date(Date.now() - 60 * 60_000).toISOString();
  unwrap(await db.from("webinar_sessions").update({ ended_at: fim, started_at: new Date(Date.now() - 2 * 60 * 60_000).toISOString(), status: "ended" }).eq("id", sessaoId), "Encerrando a sessao de teste");
  const { updated_at: versao } = await linha();
  const desde = new Date().toISOString();

  actAs(produtor);
  const rodada = ok(await actions.archiveWebinars({ items: [{ expectedUpdatedAt: versao, id: webinarId }, { id: inexistente }, { id: webinarId }] }));
  assert.deepEqual(rodada.done.map((item) => item.id), [webinarId]);
  assert.deepEqual(rodada.failed.map((item) => item.id), [inexistente]);
  assert.equal((await linha()).status, "archived");

  const auditoria = unwrap(await db.from("admin_audit_log").select("action, metadata").eq("entity_id", webinarId).eq("action", "webinar.archived").gte("occurred_at", desde), "Lendo a auditoria");
  assert.equal(auditoria.length, 1);
  assert.equal(auditoria[0].metadata.bulk, true);
});

test("3. desarquivar varios: a versao velha volta 409 e nao muda nada; a atual volta para a lista", async () => {
  actAs(produtor);
  const velha = ok(await actions.unarchiveWebinars({ items: [{ expectedUpdatedAt: "2020-01-01T00:00:00.000Z", id: webinarId }] }));
  assert.deepEqual(velha.done, []);
  assert.equal(velha.failed[0].status, 409);
  assert.equal((await linha()).status, "archived");

  const { updated_at: versao } = await linha();
  const volta = ok(await actions.unarchiveWebinars({ items: [{ expectedUpdatedAt: versao, id: webinarId }] }));
  assert.deepEqual(volta.done.map((item) => item.id), [webinarId]);
  assert.equal((await linha()).status, "published");
});
