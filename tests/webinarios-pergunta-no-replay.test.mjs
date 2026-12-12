import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import "./support/admin-action-stubs.mjs";
import { bancoEmMemoria } from "./support/webinarios-banco-em-memoria.mjs";

// A pergunta feita no replay avisa a equipe (docs/30 D160, 12/12/2026), sem banco de verdade. Aqui:
// - o e-mail "Pergunta nova no replay": o assunto, o nome de quem perguntou, a pergunta numa linha (cortada em 300), o
//   botao para o console ja nas Perguntas do replay, e a chave que deixa passar um e-mail por replay por hora;
// - queueReplayQuestionNotice: vai para quem apresenta (sem ele, quem criou), uma vez por hora por replay; fora do
//   replay, com o webinario fora do ar ou sem destinatario com e-mail, nada entra na fila; a falha do banco nao lanca;
// - a rota da pergunta so chama o aviso no replay, depois da resposta ao aluno;
// - countOpenReplayQuestions: so as abertas, nao apagadas, de replays de webinarios publicados; o webinario quando e um so;
// - o console: o endereco ?sessao=replay&aba=perguntas abre o replay nas Perguntas, e a equipe responde por escrito
//   tambem na sessao encerrada e no replay (nunca na cancelada), sem ganhar as acoes da mesa ao vivo.
// O botao Responder perguntas do encerrado esta em tests/webinarios-admin-modelo.test.mjs e tests/webinarios-admin-ao-vivo.test.mjs;
// o cartao da Visao geral em tests/admin-today.test.mjs; a tela das Perguntas em tests/webinarios-assistente-tela.test.mjs.

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith("/db/supabase/client")) {
      const source = `export function getSupabaseAdminClient() { return globalThis.__adminActionStubs.db; } export function hasSupabaseConfig() { return true; }`;
      return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
    }
    return nextResolve(specifier, context);
  }
});

process.env.NEXT_PUBLIC_SITE_URL = "https://membros.exemplo.test";

const { EMAIL_KINDS } = await import("../src/server/email/outbox-rules.ts");
const { REPLAY_QUESTION_EMAIL_WINDOW_MS, renderWebinarReplayQuestionEmail, replayQuestionEmailKey, replayQuestionExcerpt } = await import(
  "../src/server/email/templates/webinar-replay-question.ts"
);
const { REPLAY_QUESTION_EMAIL_KIND, countOpenReplayQuestions, queueReplayQuestionNotice } = await import("../src/server/webinars/replay-question-notice.ts");
const console_ = await import("../src/server/webinars/console-model.ts");
const consoleV2 = await import("../src/server/webinars/console-v2-model.ts");
const editor = await import("../src/server/webinars/editor-model.ts");
const { WEBINAR_COPY } = await import("../src/lib/webinar-copy.ts");

const WEBINAR = "cdcdcdcd-0000-4000-8000-000000000001";
const OUTRO = "cdcdcdcd-0000-4000-8000-000000000002";
const LIVE = "cdcdcdcd-0000-4000-8000-000000000011";
const REPLAY = "cdcdcdcd-0000-4000-8000-000000000012";
const REPLAY_OUTRO = "cdcdcdcd-0000-4000-8000-000000000013";
const HOST = "cdcdcdcd-0000-4000-8000-0000000000a1";
const AUTHOR = "cdcdcdcd-0000-4000-8000-0000000000a2";
const ALUNA = "cdcdcdcd-0000-4000-8000-0000000000b1";
const T0 = Date.parse("2026-12-12T15:10:00.000Z");
const LINK = `https://membros.exemplo.test/admin/comunicacao/webinarios/${WEBINAR}/sala?sessao=replay&aba=perguntas`;

const webinar = (extra = {}) => ({ cancelled_at: null, created_by: AUTHOR, deleted_at: null, host_user_id: HOST, id: WEBINAR, status: "published", title: "Live de agentes", ...extra });
const pergunta = (id, extra = {}) => ({ deleted_at: null, id, session_id: REPLAY, status: "open", user_id: ALUNA, ...extra });

function escola(seed = {}) {
  return bancoEmMemoria(
    {
      email_outbox: [],
      profiles: [
        { email: "host@exemplo.test", id: HOST },
        { email: "autor@exemplo.test", id: AUTHOR }
      ],
      webinar_questions: [],
      webinar_sessions: [
        { id: LIVE, kind: "live", status: "ended", webinar_id: WEBINAR },
        { id: REPLAY, kind: "replay", status: "live", webinar_id: WEBINAR }
      ],
      webinars: [webinar()],
      ...seed
    },
    { unique: { email_outbox: (row) => row.idempotency_key } }
  );
}

const aviso = (extra = {}) => ({ askedBy: "Ana S.", body: "Como eu ligo o agente no WhatsApp?", now: new Date(T0), questionId: "q-1", session: { id: REPLAY, kind: "replay", webinarId: WEBINAR }, ...extra });

/* ------------------------------------------------------------------------------------------------
 * O e-mail
 * ---------------------------------------------------------------------------------------------- */

test("e-mail Pergunta nova no replay: assunto, quem perguntou, a pergunta, o botao para as Perguntas do replay e o tipo na fila", () => {
  const email = renderWebinarReplayQuestionEmail({ askedBy: "Ana S.", link: LINK, question: "Como eu ligo o agente\n  no WhatsApp?", title: "Live de agentes" });

  assert.equal(email.subject, "Pergunta nova no replay: Live de agentes");
  assert.equal(email.subject, WEBINAR_COPY.email.perguntaReplayAssunto("Live de agentes"));
  assert.ok(email.text.includes("Ana S. fez uma pergunta no replay da live Live de agentes:"));
  assert.ok(email.text.includes("“Como eu ligo o agente no WhatsApp?”"), "a pergunta numa linha so");
  assert.ok(email.text.includes(LINK));
  assert.ok(email.html.includes(LINK.replaceAll("&", "&amp;")), "o botao leva ao console, ja nas Perguntas do replay");
  assert.ok(email.html.includes("Responder no console"));
  assert.ok(email.text.includes("o aluno é avisado pelo sino"));
  assert.ok(email.text.includes("no máximo uma vez por hora"));
  assert.ok(EMAIL_KINDS.includes("webinar_replay_question"), "um tipo que a fila conhece");
  assert.equal(REPLAY_QUESTION_EMAIL_KIND, "webinar_replay_question");
});

test("a pergunta comprida e cortada em 300 caracteres, e o que o aluno escreveu nunca vira HTML", () => {
  assert.equal(replayQuestionExcerpt("  oi \n\n tudo   bem  "), "oi tudo bem");
  assert.equal(replayQuestionExcerpt(null), "");
  const longa = replayQuestionExcerpt("a".repeat(900));
  assert.equal(longa.length, 300);
  assert.ok(longa.endsWith("…"));

  const email = renderWebinarReplayQuestionEmail({ askedBy: "<b>Ana</b>", link: LINK, question: "<script>alert(1)</script>", title: "Live <i>x</i>" });
  assert.doesNotMatch(email.html, /<script>|<b>Ana<\/b>|<i>x<\/i>/);
  assert.ok(email.html.includes("&lt;script&gt;"));
});

test("a chave do e-mail: a mesma dentro da hora cheia, outra na hora seguinte e outra em outro replay", () => {
  const hora = Math.floor(T0 / REPLAY_QUESTION_EMAIL_WINDOW_MS) * REPLAY_QUESTION_EMAIL_WINDOW_MS;

  assert.equal(REPLAY_QUESTION_EMAIL_WINDOW_MS, 3_600_000);
  assert.equal(replayQuestionEmailKey(REPLAY, hora), replayQuestionEmailKey(REPLAY, hora + REPLAY_QUESTION_EMAIL_WINDOW_MS - 1));
  assert.notEqual(replayQuestionEmailKey(REPLAY, hora), replayQuestionEmailKey(REPLAY, hora + REPLAY_QUESTION_EMAIL_WINDOW_MS));
  assert.notEqual(replayQuestionEmailKey(REPLAY, hora), replayQuestionEmailKey(REPLAY_OUTRO, hora));
  assert.ok(replayQuestionEmailKey(REPLAY, hora).startsWith(`webinar:replay_question:${REPLAY}:`));
});

/* ------------------------------------------------------------------------------------------------
 * O aviso
 * ---------------------------------------------------------------------------------------------- */

test("a pergunta no replay enfileira um e-mail para quem apresenta a live, com a pergunta e o endereco do console", async () => {
  const banco = escola();

  assert.equal(await queueReplayQuestionNotice(banco, aviso()), true);

  assert.equal(banco.tables.email_outbox.length, 1);
  const [email] = banco.tables.email_outbox;
  assert.equal(email.kind, "webinar_replay_question");
  assert.equal(email.to_email, "host@exemplo.test");
  assert.equal(email.user_id, HOST);
  assert.equal(email.subject, "Pergunta nova no replay: Live de agentes");
  assert.equal(email.idempotency_key, replayQuestionEmailKey(REPLAY, T0));
  assert.ok(email.text.includes("Ana S. fez uma pergunta no replay"));
  assert.ok(email.text.includes("Como eu ligo o agente no WhatsApp?"));
  assert.ok(email.text.includes(LINK));
  assert.deepEqual(email.metadata, { question_id: "q-1", session_id: REPLAY, webinar_id: WEBINAR });
});

test("no maximo um e-mail por replay por hora: a segunda pergunta da hora nao enfileira outro; a da hora seguinte, sim", async () => {
  const banco = escola();

  assert.equal(await queueReplayQuestionNotice(banco, aviso()), true);
  assert.equal(await queueReplayQuestionNotice(banco, aviso({ body: "Outra pergunta", now: new Date(T0 + 20 * 60_000), questionId: "q-2" })), false);
  assert.equal(banco.tables.email_outbox.length, 1);
  assert.ok(banco.tables.email_outbox[0].text.includes("WhatsApp"), "o primeiro e-mail fica como estava");

  assert.equal(await queueReplayQuestionNotice(banco, aviso({ body: "Mais uma", now: new Date(T0 + 60 * 60_000), questionId: "q-3" })), true);
  assert.equal(banco.tables.email_outbox.length, 2);
});

test("sem Apresentador (ou com ele sem e-mail), o e-mail vai para quem criou o webinario; sem ninguem, nada entra na fila", async () => {
  const semHost = escola({ webinars: [webinar({ host_user_id: null })] });
  assert.equal(await queueReplayQuestionNotice(semHost, aviso()), true);
  assert.equal(semHost.tables.email_outbox[0].to_email, "autor@exemplo.test");
  assert.equal(semHost.tables.email_outbox[0].user_id, AUTHOR);

  const hostSemEmail = escola({ profiles: [{ email: "  ", id: HOST }, { email: "autor@exemplo.test", id: AUTHOR }] });
  assert.equal(await queueReplayQuestionNotice(hostSemEmail, aviso()), true);
  assert.equal(hostSemEmail.tables.email_outbox[0].to_email, "autor@exemplo.test");

  const ninguem = escola({ webinars: [webinar({ created_by: null, host_user_id: null })] });
  assert.equal(await queueReplayQuestionNotice(ninguem, aviso()), false);
  assert.equal(ninguem.tables.email_outbox.length, 0);
});

test("fora do replay, com o webinario fora do ar ou sem ele, nada entra na fila; a falha do banco nao lanca", async () => {
  const banco = escola();
  for (const kind of ["live", "simulated"]) {
    assert.equal(await queueReplayQuestionNotice(banco, aviso({ session: { id: LIVE, kind, webinarId: WEBINAR } })), false, kind);
  }
  assert.equal(banco.calls.length, 0, "na live e na gravada a equipe esta na mesa: nem le o banco");

  for (const fora of [{ status: "draft" }, { status: "archived" }, { cancelled_at: "2026-12-10T00:00:00.000Z" }, { deleted_at: "2026-12-10T00:00:00.000Z" }]) {
    const outro = escola({ webinars: [webinar(fora)] });
    assert.equal(await queueReplayQuestionNotice(outro, aviso()), false, JSON.stringify(fora));
    assert.equal(outro.tables.email_outbox.length, 0);
  }

  const semWebinario = escola({ webinars: [] });
  assert.equal(await queueReplayQuestionNotice(semWebinario, aviso()), false);

  const quebrado = escola();
  quebrado.falhar("email_outbox", "upsert", { code: "XX000", message: "fila fora do ar" });
  const erros = [];
  const original = console.error;
  console.error = (...args) => erros.push(args.join(" "));
  try {
    assert.equal(await queueReplayQuestionNotice(quebrado, aviso()), false);
  } finally {
    console.error = original;
  }
  assert.equal(erros.length, 1);
  assert.match(erros[0], /aviso da pergunta no replay \(q-1\) nao enviado/);
});

test("a rota da pergunta chama o aviso so no replay e depois da resposta ao aluno", () => {
  const rota = readFileSync(new URL("../src/app/api/webinars/[id]/questions/route.ts", import.meta.url), "utf8");

  assert.match(
    rota,
    /if \(room\.session\.kind === "replay"\) \{\s*await afterReply\(async \(\) => \{\s*await queueReplayQuestionNotice\(webinarsDb\(\), \{ askedBy: result\.question\.displayName, body: result\.question\.body, now: new Date\(\), questionId: result\.question\.id, session: room\.session \}\);\s*\}\);\s*\}/
  );
  assert.ok(rota.indexOf("askStudentQuestion(") < rota.indexOf("queueReplayQuestionNotice(webinarsDb()"), "so depois de a pergunta estar gravada");
});

/* ------------------------------------------------------------------------------------------------
 * O que espera resposta
 * ---------------------------------------------------------------------------------------------- */

test("perguntas abertas nos replays: so as abertas e nao apagadas, de replays de webinarios publicados", async () => {
  const banco = escola({
    webinar_questions: [
      pergunta("q-1"),
      pergunta("q-2"),
      pergunta("q-respondida", { status: "answered" }),
      pergunta("q-dispensada", { status: "dismissed" }),
      pergunta("q-apagada", { deleted_at: "2026-12-11T00:00:00.000Z" }),
      pergunta("q-da-live", { session_id: LIVE })
    ]
  });

  assert.deepEqual(await countOpenReplayQuestions(banco), { count: 2, webinarId: WEBINAR }, "todas do mesmo replay: o cartao leva direto ao console dele");
});

test("perguntas abertas em dois replays: a soma, sem webinario; o replay de um webinario fora do ar ou cancelado nao conta", async () => {
  const doisReplays = {
    webinar_sessions: [
      { id: REPLAY, kind: "replay", status: "live", webinar_id: WEBINAR },
      { id: REPLAY_OUTRO, kind: "replay", status: "live", webinar_id: OUTRO }
    ],
    webinar_questions: [pergunta("q-1"), pergunta("q-2", { session_id: REPLAY_OUTRO }), pergunta("q-3", { session_id: REPLAY_OUTRO })]
  };

  assert.deepEqual(await countOpenReplayQuestions(escola({ ...doisReplays, webinars: [webinar(), webinar({ id: OUTRO })] })), { count: 3, webinarId: null });
  assert.deepEqual(await countOpenReplayQuestions(escola({ ...doisReplays, webinars: [webinar(), webinar({ id: OUTRO, status: "archived" })] })), { count: 1, webinarId: WEBINAR });
  assert.deepEqual(await countOpenReplayQuestions(escola({ ...doisReplays, webinars: [webinar({ cancelled_at: "2026-12-10T00:00:00.000Z" }), webinar({ id: OUTRO, deleted_at: "2026-12-10T00:00:00.000Z" })] })), { count: 0, webinarId: null });

  const replayCancelado = escola({ webinar_questions: [pergunta("q-1")], webinar_sessions: [{ id: REPLAY, kind: "replay", status: "cancelled", webinar_id: WEBINAR }] });
  assert.deepEqual(await countOpenReplayQuestions(replayCancelado), { count: 0, webinarId: null });
  assert.deepEqual(await countOpenReplayQuestions(escola()), { count: 0, webinarId: null }, "sem pergunta nenhuma");
  assert.deepEqual(await countOpenReplayQuestions(escola({ webinar_sessions: [] })), { count: 0, webinarId: null }, "sem replay nenhum");
});

/* ------------------------------------------------------------------------------------------------
 * O console
 * ---------------------------------------------------------------------------------------------- */

test("o endereco das Perguntas do replay: ?sessao=replay abre o replay do webinario e ?aba=perguntas abre a aba", () => {
  const sessao = (id, extra = {}) => ({ id, kind: "live", scheduledAt: new Date(T0 - 86_400_000).toISOString(), status: "ended", ...extra });
  const live = sessao("live");
  const replay = sessao("r-1", { kind: "replay", status: "live" });
  const replayCancelado = sessao("r-0", { kind: "replay", status: "cancelled" });

  assert.equal(editor.WEBINAR_REPLAY_SESSION, "replay");
  assert.equal(editor.webinarReplayQuestionsHref(WEBINAR), `/admin/comunicacao/webinarios/${WEBINAR}/sala?sessao=replay&aba=perguntas`);
  assert.equal(console_.pickConsoleSession([live, replay], "replay", T0)?.id, "r-1");
  assert.equal(console_.pickConsoleSession([replayCancelado, live, replay], "replay", T0)?.id, "r-1", "pula o replay cancelado");
  assert.equal(console_.pickConsoleSession([live], "replay", T0)?.id, "live", "sem replay: a sessao de sempre");
  assert.equal(console_.pickConsoleSession([live, replay], null, T0)?.id, "live", "sem pedir, o replay continua por ultimo");

  const abas = consoleV2.consoleTabsFor({ kind: "replay" });
  assert.ok(abas.includes("perguntas"), "o console do replay tem a aba Perguntas");
  assert.deepEqual(consoleV2.consoleInitialView("perguntas", abas), { tab: "perguntas" });
  assert.deepEqual(consoleV2.consoleInitialView(null, abas), { tab: "chat" });
  assert.deepEqual(consoleV2.consoleInitialView("nao-existe", abas), { tab: "chat" });
  assert.deepEqual(consoleV2.consoleInitialView("perguntas", []), { tab: "chat" }, "sem sessao, o Chat de sempre");

  const pagina = readFileSync(new URL("../src/app/admin/(v2)/comunicacao/webinarios/[id]/sala/page.tsx", import.meta.url), "utf8");
  assert.match(pagina, /initialTab=\{firstParam\(query\[WEBINAR_CONSOLE_TAB_PARAM\]\)\}/);
});

test("a equipe responde por escrito tambem na sessao encerrada e no replay, nunca na cancelada; as acoes da mesa continuam so no ar", () => {
  const sessao = (extra = {}) => ({ kind: "live", status: "live", ...extra });

  assert.equal(console_.canTeamAnswerOn(sessao()), true);
  assert.equal(console_.canTeamAnswerOn(sessao({ status: "ended" })), true);
  assert.equal(console_.canTeamAnswerOn(sessao({ kind: "replay", status: "live" })), true);
  assert.equal(console_.canTeamAnswerOn(sessao({ kind: "replay", status: "ended" })), true);
  assert.equal(console_.canTeamAnswerOn(sessao({ status: "cancelled" })), false);
  assert.equal(console_.canTeamActOn(sessao({ kind: "replay", status: "live" })), false, "o chat, a Na tela e a moderacao nao abrem no replay");

  const tela = readFileSync(new URL("../src/components/admin/v2/communication/webinars/session-console/session-console.tsx", import.meta.url), "utf8");
  assert.match(tela, /const canAnswer = session \? canTeamAnswerOn\(session\) : false;/);
  assert.match(tela, /<ConsoleQuestions\s+[^>]*?canAct=\{canAnswer\}\s+[^>]*?liveAnswer=\{canAct\}/s, "a resposta escrita vale; Respondida ao vivo so com a mesa no ar");
});
