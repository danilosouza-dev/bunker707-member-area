import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { actAs, provedorFalso } from "../support/integration-hooks.mjs";
import { createLocalAdminClient, unwrap } from "../support/local-db.mjs";
import {
  ESCOLA_DE_TESTE,
  limparConversasDeIa,
  limparProvedoresDeIa,
  limparTranscricaoDeTeste,
  seedEscolaDeTeste,
  usuarioDeTeste
} from "../fixtures/escola-de-teste.mjs";

// Limite de perguntas de IA por aluno em 24 horas, com pedidos ao mesmo tempo (docs/06, Tutor IA).
// A conta que vale e a do banco: `start_tutor_question_atomic` e `start_platform_guide_question_atomic`
// contam e gravam na mesma transacao, sob a mesma trava por aluno (migracao `202612200001`). Antes
// dela, o Tutor contava no app e cada pergunta em paralelo, em chats diferentes, passava: este arquivo
// falha sem a migracao. Banco de verdade e provedor falso, como em tutor-ia.test.mjs.
//
// O pool tem seis conexoes para que nenhuma resposta aceita fique sem conexao livre: a reserva de
// conexao pula a que outro pedido esta usando naquele instante, e aqui sobem ate seis de uma vez.

const db = createLocalAdminClient();
const contas = await seedEscolaDeTeste(db);
const conversasDoTutor = await import("../../src/app/api/tutor/lessons/[lessonId]/conversations/route.ts");
const mensagensDoTutor = await import("../../src/app/api/tutor/conversations/[conversationId]/messages/route.ts");
const conversasDaDiretora = await import("../../src/app/api/guide/conversations/route.ts");
const mensagensDaDiretora = await import("../../src/app/api/guide/conversations/[conversationId]/messages/route.ts");
const transcricao = await import("../../src/app/api/admin/lessons/[lessonId]/transcript/route.ts");
const { removeAIProviderConfig, saveAIProviderConfig } = await import("../../src/server/ai/provider-config.ts");
const { removeAIProviderConnection, saveAIProviderAPIConnection } = await import("../../src/server/ai/provider-connections.ts");
const { createTutorConversation, submitTutorQuestion } = await import("../../src/server/ai/tutor.ts");

const { curso } = ESCOLA_DE_TESTE;
const aluna = usuarioDeTeste(contas.aluna);
const produtor = usuarioDeTeste(contas.produtor);
const aula = curso.aulas.aula1;
const alunos = [contas.aluna.id, contas.alunaAcessoExpirado.id];
const LIMITE = 3;
const NO_LIMITE = "Voce atingiu o limite de perguntas das ultimas 24 horas.";
const TRANSCRICAO_SRT = `1
00:00:05,000 --> 00:00:09,000
Um agente de inteligencia artificial e um programa que decide sozinho qual e o proximo passo.

2
00:00:12,000 --> 00:00:18,000
O agente usa ferramentas para agir no mundo, como buscar na web ou enviar um e-mail.
`;

const rotaAula = { params: Promise.resolve({ lessonId: aula }) };
const rota = (conversationId) => ({ params: Promise.resolve({ conversationId }) });

function pedido(body, method = "POST") {
  return new Request("http://127.0.0.1:3100/api", {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json" },
    method
  });
}

async function criarChatDoTutor() {
  const response = await conversasDoTutor.POST(pedido({ contentId: curso.id }), rotaAula);
  const body = await response.json();
  assert.equal(response.status, 201, body.error);
  return body.data;
}

async function criarChatDaDiretora() {
  const response = await conversasDaDiretora.POST();
  const body = await response.json();
  assert.equal(response.status, 201, body.error);
  return body.data;
}

async function perguntar(rotaDeMensagens, conversationId, question) {
  const response = await rotaDeMensagens.POST(pedido({ clientRequestId: randomUUID(), question }), rota(conversationId));
  return { body: await response.json(), conversationId, status: response.status };
}

const perguntarAoTutor = (conversationId, question) => perguntar(mensagensDoTutor, conversationId, question);
const perguntarADiretora = (conversationId, question) => perguntar(mensagensDaDiretora, conversationId, question);

/** As perguntas que o limite conta: as do aluno nas ultimas 24 horas, de qualquer agente. */
async function perguntasGravadas(userId) {
  const result = await db
    .from("ai_messages")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("role", "user")
    .gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  if (result.error) throw new Error(`Contando perguntas de IA: ${result.error.message}`);
  return result.count ?? 0;
}

const mensagensDoChat = async (conversationId) => unwrap(
  await db.from("ai_messages").select("role,status").eq("conversation_id", conversationId).order("message_sequence"),
  "Lendo ai_messages"
);

function conferirSoAsQueCabem(respostas) {
  const aceitas = respostas.filter((resposta) => resposta.status === 200);
  const recusadas = respostas.filter((resposta) => resposta.status === 429);
  assert.deepEqual(
    respostas.map((resposta) => resposta.status).sort(),
    [...Array(LIMITE).fill(200), ...Array(respostas.length - LIMITE).fill(429)],
    `so ${LIMITE} cabem no limite: ${JSON.stringify(respostas.map((resposta) => [resposta.status, resposta.body.error]))}`
  );
  for (const recusada of recusadas) assert.equal(recusada.body.error, NO_LIMITE, "a mesma frase de sempre");
  return { aceitas, recusadas };
}

const conexoes = [];

before(async () => {
  await limparConversasDeIa(db, alunos);
  await limparTranscricaoDeTeste(db, aula);
  await limparProvedoresDeIa(db);
  provedorFalso.zerar();

  actAs(produtor);
  const response = await transcricao.PUT(pedido({ format: "srt", language: "pt-BR", text: TRANSCRICAO_SRT }, "PUT"), rotaAula);
  assert.equal(response.status, 200, (await response.json()).error);
  await saveAIProviderConfig({ actorId: produtor.id, dailyQuestionLimit: LIMITE, defaultModel: "modelo-de-teste", provider: "openai" });

  for (let numero = 1; numero <= 6; numero += 1) {
    conexoes.push(await saveAIProviderAPIConnection({
      actorId: produtor.id,
      apiKey: `sk-teste-de-integracao-limite-${numero}`,
      label: `Conexao de teste ${numero}`,
      provider: "openai"
    }));
  }
});

after(async () => {
  for (const conexao of conexoes) await removeAIProviderConnection(conexao.id, produtor.id).catch(() => undefined);
  await removeAIProviderConfig("openai", produtor.id).catch(() => undefined);
  await limparProvedoresDeIa(db);
  await limparConversasDeIa(db, alunos);
  await limparTranscricaoDeTeste(db, aula);
  provedorFalso.zerar();
});

test("seis perguntas ao Tutor ao mesmo tempo, cada uma num chat, com limite de 3: tres respondem, tres recebem 429 e so tres chegam ao provedor", async () => {
  provedorFalso.zerar();
  actAs(aluna);
  const chats = [];
  for (let numero = 1; numero <= 6; numero += 1) chats.push(await criarChatDoTutor());

  const respostas = await Promise.all(chats.map((chat, indice) => perguntarAoTutor(chat.id, `Pergunta ${indice + 1} sobre agentes?`)));
  const { aceitas, recusadas } = conferirSoAsQueCabem(respostas);

  assert.equal(await perguntasGravadas(contas.aluna.id), LIMITE, "o banco guarda so as perguntas que cabem no limite");
  assert.equal(provedorFalso.chamadas.length, LIMITE, "pergunta recusada nao gasta o provedor");

  for (const aceita of aceitas) {
    assert.deepEqual((await mensagensDoChat(aceita.conversationId)).map((row) => [row.role, row.status]), [["user", "completed"], ["assistant", "completed"]]);
  }
  for (const recusada of recusadas) {
    assert.deepEqual(await mensagensDoChat(recusada.conversationId), [], "o chat recusado fica sem mensagem nenhuma");
  }

  // No limite, mais uma rodada em paralelo nao passa nenhuma, em chat nenhum.
  const outraRodada = await Promise.all(chats.map((chat) => perguntarAoTutor(chat.id, "Mais uma?")));
  assert.deepEqual(outraRodada.map((resposta) => resposta.status), Array(6).fill(429));
  assert.equal(await perguntasGravadas(contas.aluna.id), LIMITE);
  assert.equal(provedorFalso.chamadas.length, LIMITE);
});

test("o limite e o da configuracao: o produtor sobe para 4 e so mais uma pergunta passa, mesmo com tres ao mesmo tempo", async () => {
  await saveAIProviderConfig({ actorId: produtor.id, dailyQuestionLimit: LIMITE + 1, defaultModel: "modelo-de-teste", provider: "openai" });

  try {
    actAs(aluna);
    const chats = [await criarChatDoTutor(), await criarChatDoTutor(), await criarChatDoTutor()];
    const respostas = await Promise.all(chats.map((chat) => perguntarAoTutor(chat.id, "E as ferramentas?")));

    assert.deepEqual(respostas.map((resposta) => resposta.status).sort(), [200, 429, 429]);
    assert.equal(await perguntasGravadas(contas.aluna.id), LIMITE + 1);
  } finally {
    await saveAIProviderConfig({ actorId: produtor.id, dailyQuestionLimit: LIMITE, defaultModel: "modelo-de-teste", provider: "openai" });
  }
});

test("Tutor e IA Diretor dividem o mesmo limite: tres perguntas a cada um ao mesmo tempo, e so tres passam no total", async () => {
  await limparConversasDeIa(db, alunos);
  provedorFalso.zerar();

  actAs(aluna);
  const doTutor = [await criarChatDoTutor(), await criarChatDoTutor(), await criarChatDoTutor()];
  const daDiretora = [await criarChatDaDiretora(), await criarChatDaDiretora(), await criarChatDaDiretora()];

  const respostas = await Promise.all([
    ...doTutor.map((chat) => perguntarAoTutor(chat.id, "O que e um agente?")),
    ...daDiretora.map((chat) => perguntarADiretora(chat.id, "Por onde eu comeco?"))
  ]);
  conferirSoAsQueCabem(respostas);

  assert.equal(await perguntasGravadas(contas.aluna.id), LIMITE, "a soma dos dois agentes nao passa do limite");
  assert.equal(provedorFalso.chamadas.length, LIMITE);
});

test("um aluno nao segura o outro: duas alunas perguntam ao mesmo tempo, cinco vezes cada, e cada uma tem as suas tres", async () => {
  await limparConversasDeIa(db, alunos);
  provedorFalso.zerar();

  // Direto na funcao do servidor: a rota le a sessao, que nos testes e uma pessoa por vez.
  const chats = [];
  for (const userId of alunos) {
    for (let numero = 1; numero <= 5; numero += 1) {
      chats.push({ chat: await createTutorConversation({ contentId: curso.id, lessonId: aula, userId }), userId });
    }
  }

  const resultados = await Promise.allSettled(chats.map(({ chat, userId }) => submitTutorQuestion({
    clientRequestId: randomUUID(),
    conversationId: chat.id,
    question: "Para que serve a memoria do agente?",
    userId
  })));

  for (const userId of alunos) {
    const dela = resultados.filter((_, indice) => chats[indice].userId === userId);
    const recusadas = dela.filter((resultado) => resultado.status === "rejected");
    assert.equal(dela.filter((resultado) => resultado.status === "fulfilled").length, LIMITE, JSON.stringify(recusadas.map((resultado) => resultado.reason?.message)));
    assert.equal(recusadas.length, 5 - LIMITE);
    for (const recusada of recusadas) {
      assert.equal(recusada.reason.status, 429);
      assert.equal(recusada.reason.message, NO_LIMITE);
    }
    assert.equal(await perguntasGravadas(userId), LIMITE);
  }

  assert.equal(provedorFalso.chamadas.length, LIMITE * alunos.length);
});
