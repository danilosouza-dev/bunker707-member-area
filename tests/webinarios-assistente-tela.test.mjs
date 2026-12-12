import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import "./support/transpile-tsx.mjs";

// O Assistente e o Atendimento desenhados (docs/30 §1.3, §1.6, §2.2, §2.4, §6.6, §9 e D24; docs/18 §2.2), no Node com
// react-dom/server e as Server Actions como dubles: no chat da sala (o comentario do YouTube), o selo Assistente no lugar
// do nome (e o "Assistente, há 2 minutos:" do leitor de tela, antes do texto, sem repetir o papel) e "Falar com a equipe" so na
// resposta do Assistente a uma mensagem do proprio aluno (nunca no "ver como"); a
// linha da dica (respondendo, limite, "@assistente", a equipe responde depois); o pronto do pedido; na aba Perguntas,
// o selo na resposta do Assistente; o painel Atendimento do console (Atender / Pausar, Responder tudo e os avisos de
// Assistente desligado, quem atende com as perguntas abertas, "Ninguem atendendo", a fila com origem, Pediu a equipe,
// com quem esta, o que o Assistente fez, Assumir, Devolver, Passar para e Responder; sem permissao, so leitura); o
// card Assistente do editor em cada estado (migracao pendente, ambiente desligado, sem IA, o formulario); as marcas
// no painel Perguntas; e as frases todas de WEBINAR_COPY (nenhum texto com acento nos arquivos novos).

const fail = `const fail = async () => ({ error: "Falhou.", ok: false, status: 500 });`;
const STUBS = {
  "@/server/webinars/assistant-actions": `${fail}
export const loadAssistantEditor = fail; export const saveAssistant = fail; export const loadAttendanceSnapshot = fail; export const setReplyAll = fail; export const pingAttendant = fail; export const assign = fail; export const editAssistantAnswer = fail;`,
  "@/server/webinars/room-actions": `${fail}
export const answerQuestion = fail; export const replyToQuestion = fail; export const deleteQuestionReply = fail; export const sendTeamMessage = fail; export const setQuestionStatus = fail;`
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (STUBS[specifier]) {
      return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(STUBS[specifier])}` };
    }
    return nextResolve(specifier, context);
  }
});

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { RoomChatPanel } = await import("../src/components/member/webinars/room/room-chat.tsx");
const { RoomQuestionItem } = await import("../src/components/member/webinars/room/room-questions.tsx");
const { RoomStageBadges } = await import("../src/components/member/webinars/room/room-stage-badges.tsx");
const { AssistantHandoff } = await import("../src/components/member/webinars/room/assistant/assistant-handoff.tsx");
const { AssistantHint, assistantHintText } = await import("../src/components/member/webinars/room/assistant/assistant-hint.tsx");
const { ownAssistantEnabled } = await import("../src/components/member/webinars/room/assistant/use-room-assistant.ts");
const { AttendancePanel } = await import("../src/components/admin/v2/communication/webinars/assistant/attendance-panel.tsx");
const { AssistantCardBody } = await import("../src/components/admin/v2/communication/webinars/assistant-card.tsx");
const editorModel = await import("../src/components/admin/v2/communication/webinars/assistant/assistant-editor-model.ts");
const { ConsoleQuestions } = await import("../src/components/admin/v2/communication/webinars/session-console/console-questions.tsx");
const { WEBINAR_COPY } = await import("../src/lib/webinar-copy.ts");

const COPY = WEBINAR_COPY.assistente;
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const textOf = (markup) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const count = (markup, pattern) => (markup.match(pattern) ?? []).length;
const noop = () => undefined;
const NOW = Date.parse("2026-11-05T23:10:00.000Z");

/* ------------------------------------------------------------------------------------------------
 * A sala do aluno
 * ---------------------------------------------------------------------------------------------- */

// Na Live ao vivo, a hora embaixo do balao e a que o servidor gravou (sentAt): as 20:10 de Sao Paulo.
const msg = (id, extra = {}) => ({ body: `texto ${id}`, displayName: "Ana S.", id, kind: "message", mine: false, offsetMs: 600_000, pending: false, pinned: false, replyToId: null, role: "student", sentAt: "2026-11-05T23:10:00.000Z", ...extra });

function chat(props = {}) {
  return render(RoomChatPanel, {
    chatMode: "open",
    consented: true,
    displayName: "Ana S.",
    error: null,
    messages: [
      msg("m-minha", { body: "@assistente quanto custa?", mine: true }),
      msg("m-outro", { body: "@assistente e o bonus?", displayName: "Zé" }),
      msg("a-minha", { body: "Custa R$ 997.", displayName: "Assistente", kind: "answer", replyToId: "m-minha", role: "ai" }),
      msg("a-outro", { body: "Tem bonus.", displayName: "Assistente", kind: "answer", replyToId: "m-outro", role: "ai" }),
      msg("t-1", { body: "Oi, turma!", displayName: "Bia E.", role: "team" })
    ],
    // O agora do servidor, 2 minutos depois das mensagens (o aparelho atrasado 1 minuto, com o skew).
    nowMs: NOW + 60_000,
    onRemoveMine: async () => 0,
    onSend: async () => ({ pending: false }),
    phase: "live",
    pinned: null,
    readOnly: false,
    sessionId: "s1",
    skewMs: 60_000,
    slowUntilMs: null,
    timeKind: "live",
    webinarId: "w1",
    ...props
  });
}

test("chat da sala: o selo Assistente no lugar do nome (e 'Assistente, há 2 minutos:' para o leitor de tela, antes do texto, sem repetir o papel) e 'Falar com a equipe' so na resposta do Assistente a mensagem do proprio aluno", () => {
  const markup = chat();
  // O comentario do Chat vai do data-room-message ate o proximo <li ou o fim da lista.
  const bloco = (id) => {
    const inicio = markup.indexOf(`data-room-message="${id}"`);
    const fins = [markup.indexOf("<li", inicio), markup.indexOf("</ol>", inicio)].filter((fim) => fim > inicio);
    return markup.slice(inicio, Math.min(...fins));
  };
  // No estilo do YouTube (o comentario): a linha do autor (o selo no lugar do nome e o tempo) e so para quem ve; o
  // leitor de tela ouve o papel e o tempo antes do texto, uma vez so; o "Falar com a equipe" vem na linha de acoes.
  assert.match(textOf(bloco("a-minha")), /> Assistente há 2 minutos Assistente, há 2 minutos: Custa R\$ 997\. Falar com a equipe$/, "a linha do autor, o prefixo do leitor de tela, o texto e o pedido");
  assert.match(bloco("a-minha"), /<p aria-hidden="true" class="[^"]*" data-room-message-meta=""><span class="[^"]*\bbg-room-control\b[^"]*">Assistente<\/span><time /, "so o selo, com o nome dentro");
  assert.doesNotMatch(textOf(bloco("a-minha")), /Assistente, Assistente/, "o papel nao se repete");
  assert.match(bloco("a-minha"), /lucide-sparkles/, "o avatar do Assistente");
  assert.match(bloco("a-minha"), /<div class="-ml-2 mt-1 flex min-h-8 items-center"><div><button[^>]*data-testid="assistant-handoff"/, "o pedido na linha de acoes");
  assert.match(textOf(bloco("a-minha")), new RegExp(COPY.aluno.falarComAEquipe));
  assert.doesNotMatch(bloco("a-outro"), /assistant-handoff/, "a resposta a outro aluno nao tem o botao");
  assert.match(textOf(bloco("a-outro")), /Assistente, há 2 minutos: Tem bonus\./, "mas leva o selo");
  // O "@assistente" da pergunta do aluno em peso 600.
  assert.match(bloco("m-minha"), /<span class="font-semibold">@assistente<\/span> quanto custa\?/);
  assert.doesNotMatch(bloco("t-1"), /assistant-handoff/);
  assert.equal(count(markup, /data-testid="assistant-handoff"/g), 1);

  const verComo = chat({ readOnly: true });
  assert.equal(count(verComo, /data-testid="assistant-handoff"/g), 0, "no 'ver como' nada de pedido");
  assert.match(textOf(verComo), new RegExp(WEBINAR_COPY.aluno.previaSemGravar));
  assert.doesNotMatch(verComo, /data-testid="assistant-hint"/);

  const semIds = chat({ sessionId: null, webinarId: null });
  assert.doesNotMatch(semIds, /data-testid="assistant-handoff"/, "sem o webinario e a sessao, nada de pedido (so o papel)");
  assert.match(textOf(semIds), /Assistente/);
});

test("o Assistente lido pela sala (docs/31 V2-4): o chat usa o estado que a sala passa, sem ler de novo; sem ele, o painel le sozinho como antes", () => {
  // O servidor nao roda efeitos: sem a prop, o estado do proprio painel e o desligado ate a primeira leitura no navegador.
  // A linha da dica aparece direto no campo de antes (a gaveta do vertical, look classic); no campo do YouTube ela so
  // aparece com o campo aberto (o foco), que o servidor nunca pinta.
  const sozinho = chat({ look: "classic" });
  assert.doesNotMatch(sozinho, /data-assistant-hint="call"/, "sem a prop, nada lido ainda");
  // Com o estado da sala (ligado, ninguem atendendo), a dica "@assistente" aparece ja na primeira pintura: o painel usa
  // o estado recebido, e a leitura dele fica desligada (enabled false), sem um segundo pedido por minuto.
  const daSala = { handoff: async () => true, state: { attendantsOnline: 0, enabled: true, replyAll: false } };
  const comSala = chat({ assistant: daSala, look: "classic" });
  assert.match(comSala, /data-assistant-hint="call"/);
  assert.match(textOf(comSala), new RegExp(COPY.aluno.chamarAssistente.replace(/[.@]/g, "\\$&")));
  assert.equal(count(comSala, /data-testid="assistant-handoff"/g), 1, "o Falar com a equipe continua na resposta a mim");
  // Desligado na sala: nada de dica, mesmo com o painel podendo ler.
  assert.doesNotMatch(chat({ assistant: { ...daSala, state: { attendantsOnline: 0, enabled: false, replyAll: false } }, look: "classic" }), /data-assistant-hint="call"/);
  // No campo do YouTube fechado, nada de dica (ela entra no `hint`, so com o campo aberto); o pedido continua.
  const fechado = chat({ assistant: daSala });
  assert.doesNotMatch(fechado, /data-assistant-hint/);
  assert.equal(count(fechado, /data-testid="assistant-handoff"/g), 1);
});

test("ownAssistantEnabled: o chat e a aba Perguntas so leem o Assistente sozinhos sem o estado da sala e fora do so leitura (nada de um segundo pedido por minuto)", () => {
  const daSala = { handoff: async () => true, state: { attendantsOnline: 0, enabled: true, replyAll: false } };
  // Com o estado da sala (as duas salas passam o dela, docs/31 V2-4): a leitura propria desligada, em qualquer caso.
  assert.equal(ownAssistantEnabled({ readOnly: false, shared: daSala }), false, "o chat com a sala");
  assert.equal(ownAssistantEnabled({ enabled: true, readOnly: false, shared: daSala }), false, "a aba Perguntas com a sala");
  assert.equal(ownAssistantEnabled({ readOnly: false, shared: { ...daSala, state: { ...daSala.state, enabled: false } } }), false, "o Assistente desligado na sala tambem conta como estado");
  // Sem a sala (o chat solto, os paineis antigos): o painel le, menos no so leitura e com a aba desligada.
  assert.equal(ownAssistantEnabled({ readOnly: false, shared: undefined }), true);
  assert.equal(ownAssistantEnabled({ readOnly: false, shared: null }), true);
  assert.equal(ownAssistantEnabled({ enabled: true, readOnly: false, shared: undefined }), true);
  assert.equal(ownAssistantEnabled({ readOnly: true, shared: undefined }), false, "no 'ver como', nada lido");
  assert.equal(ownAssistantEnabled({ enabled: false, readOnly: false, shared: undefined }), false, "a aba Perguntas desligada");
});

test("o selo Assistente no palco (docs/31 V2-4): aparece com o Assistente ligado, embaixo a direita antes da coluna de miniaturas, so a partir de lg; some sem ele", () => {
  const ligado = render(RoomStageBadges, { assistantOn: true, presenterName: null, recording: false, topLeft: null });
  const selo = ligado.match(/<span [^>]*data-room-badge="assistant">[\s\S]*?<\/span>/)?.[0] ?? "";
  assert.match(selo, /lucide-sparkles/);
  assert.match(textOf(selo), /^Assistente$/);
  assert.match(selo, /class="[^"]*bottom-\[calc\(1rem\+var\(--room-video-bottom,0px\)\)\] right-\[calc\(var\(--room-video-right\)\+16px\)\][^"]*\bhidden lg:inline-flex"/, "antes da coluna e so no computador (no celular o canto e do Modo cinema)");
  assert.match(selo, /bg-room-on-video-bg[^"]*text-room-on-video-fg/, "os tokens de cima do video (a pilula branca no claro)");
  assert.equal(render(RoomStageBadges, { assistantOn: false, presenterName: null, recording: false, topLeft: null }), "", "desligado (e sem mais nada), nenhum selo");
});

test("a linha do Assistente: respondendo, limite, a dica @assistente e a equipe responde depois; nada sem o que dizer", () => {
  assert.equal(assistantHintText("waiting"), COPY.aluno.respondendo);
  assert.equal(assistantHintText("limit"), COPY.aluno.limite);
  assert.equal(assistantHintText("call"), COPY.aluno.chamarAssistente);
  assert.equal(assistantHintText("team_later"), COPY.aluno.equipeRespondeDepois);
  assert.equal(assistantHintText("none"), null);
  const dica = render(AssistantHint, { state: "call" });
  assert.match(dica, /aria-live="polite"/);
  assert.match(dica, /data-assistant-hint="call"/);
  assert.match(textOf(dica), /Escreva @assistente para perguntar ao Assistente\./);
  assert.equal(render(AssistantHint, { state: "none" }), "");
});

test("Falar com a equipe: o botao em pilula S de texto, sem icone; depois, o pronto (e o sino quando ninguem esta atendendo)", () => {
  const botao = render(AssistantHandoff, { attendantsOnline: 0, onRequest: async () => true });
  assert.match(textOf(botao), /Falar com a equipe/);
  // A pilula S de texto do YouTube (spec §8.3): 32 px, raio total, sem fundo, 12/18 peso 500, sem o Headset.
  const classes = (/<button[^>]*class="([^"]*)"/.exec(botao)?.[1] ?? "").split(/\s+/);
  for (const classe of ["h-8", "px-3", "rounded-full", "bg-transparent", "text-room-fg", "text-xs", "font-medium", "leading-[18px]"]) {
    assert.ok(classes.includes(classe), `o pedido tem ${classe}`);
  }
  assert.doesNotMatch(botao, /<svg/, "sem icone");
  assert.match(botao, /data-testid="assistant-handoff"/);
  assert.doesNotMatch(botao, /disabled=""/);
  assert.match(render(AssistantHandoff, { attendantsOnline: 0, onRequest: async () => true, readOnly: true }), /disabled=""/);
  assert.equal(textOf(render(AssistantHandoff, { attendantsOnline: 0, done: true, onRequest: async () => true })), `${COPY.aluno.pedidoEnviado} ${COPY.aluno.equipeRespondeDepois}`);
  assert.equal(textOf(render(AssistantHandoff, { attendantsOnline: 2, done: true, onRequest: async () => true })), COPY.aluno.pedidoEnviado);
});

test("aba Perguntas: a resposta do Assistente leva o selo (e o 'Assistente:' do leitor de tela) e o pedido abaixo", () => {
  const pergunta = { anonymous: false, answerSource: "ai", answerText: "Sim, ha certificado.", answeredLive: false, body: "Tem certificado?", createdAt: new Date(NOW).toISOString(), displayName: "Ana S.", handoffRequested: false, id: "q1", mine: true, status: "answered", upvotes: 2, voted: false };
  // A gaveta do vertical (look classic): o cartao de antes.
  const markup = render(RoomQuestionItem, { footer: createElement("span", { "data-rodape": "" }, "rodape"), onVote: noop, question: pergunta });
  assert.match(markup, /data-testid="question-answer-assistant"/);
  assert.match(textOf(markup), /Respondida por escrito Assistente Assistente: Sim, ha certificado\./);
  assert.match(markup, /data-rodape/);
  const daEquipe = render(RoomQuestionItem, { onVote: noop, question: { ...pergunta, answerSource: "team" } });
  assert.doesNotMatch(daEquipe, /question-answer-assistant/);

  // A sala (look comment, Y10): a resposta fica no fio "1 resposta", no bloco #resposta-q1, presente mesmo fechado; o
  // fio diz que foi por escrito, e o "Falar com a equipe" vai na linha de acoes da resposta.
  /** O bloco da resposta, do #resposta- ate o fim do item. */
  const respostaDe = (html) => html.slice(html.indexOf('id="resposta-q1">') + 'id="resposta-q1">'.length);
  for (const threadOpen of [true, false]) {
    const fio = render(RoomQuestionItem, { footer: createElement("span", { "data-rodape": "" }, "rodape"), look: "comment", onVote: noop, question: pergunta, threadOpen });
    assert.match(fio, /<div class="[^"]*" data-testid="question-answer-assistant"( hidden="")? id="resposta-q1">/, `o bloco da resposta (aberto: ${threadOpen})`);
    assert.equal(/data-testid="question-answer-assistant" hidden=""/.test(fio), !threadOpen);
    assert.match(textOf(respostaDe(fio)), /^Assistente Assistente: Sim, ha certificado\. rodape/);
    assert.match(respostaDe(fio), /data-rodape/, "o pedido na resposta");
    assert.doesNotMatch(fio, /Respondida por escrito/);
  }
  const fioDaEquipe = render(RoomQuestionItem, { look: "comment", onVote: noop, question: { ...pergunta, answerSource: "team", mine: false }, threadOpen: false });
  assert.doesNotMatch(fioDaEquipe, /question-answer-assistant/);
  assert.match(textOf(respostaDe(fioDaEquipe)), /^Equipe Equipe: Sim, ha certificado\./);
});

/* ------------------------------------------------------------------------------------------------
 * O console: Atendimento e Perguntas
 * ---------------------------------------------------------------------------------------------- */

const EU = "u-eu";
const BIA = "u-bia";

function retrato(extra = {}) {
  return {
    assistant: { aiAvailable: true, envEnabled: true, replyAll: false, settingsEnabled: true },
    attendants: [
      { lastSeenAt: new Date(NOW).toISOString(), name: "Bia A.", online: true, openCount: 2, status: "online", userId: BIA },
      { lastSeenAt: new Date(NOW).toISOString(), name: "Eu T.", online: true, openCount: 1, status: "online", userId: EU },
      { lastSeenAt: new Date(NOW - 600_000).toISOString(), name: "Caio F.", online: false, openCount: 0, status: "online", userId: "u-caio" }
    ],
    distributed: 0,
    me: { online: true, status: "online" },
    names: { [BIA]: "Bia A.", [EU]: "Eu T." },
    open: true,
    pendingMigration: false,
    queue: [
      { aiStatus: "answered", anonymous: false, answerSource: "ai", assignedTo: BIA, body: "@assistente nao entendi", createdAt: new Date(NOW - 60_000).toISOString(), displayName: "Ana S.", handoffRequested: true, id: "m1", target: "chat" },
      { aiStatus: "pending", anonymous: true, answerSource: null, assignedTo: null, body: "Tem certificado?", createdAt: new Date(NOW - 30_000).toISOString(), displayName: "Aluno 123", handoffRequested: false, id: "q1", target: "question" },
      { aiStatus: null, anonymous: false, answerSource: null, assignedTo: EU, body: "E o bonus?", createdAt: new Date(NOW - 20_000).toISOString(), displayName: "Zé", handoffRequested: false, id: "q2", target: "question" }
    ],
    questionMarks: {},
    serverTime: new Date(NOW).toISOString(),
    sessionId: "s1",
    sessionKind: "simulated",
    webinarId: "w1",
    ...extra
  };
}

function painel(snapshot = retrato(), extra = {}) {
  return render(AttendancePanel, { busyKey: null, canAct: true, currentUserId: EU, error: null, onAnswer: async () => true, onAssign: noop, onReplyAll: noop, onToggleAttending: noop, snapshot, ...extra });
}

test("painel Atendimento: Pausar de quem atende, Responder tudo, quem atende com as perguntas abertas, e a fila com origem, Pediu a equipe, com quem esta e o que o Assistente fez", () => {
  const markup = painel();
  const text = textOf(markup);
  assert.match(text, /Atendimento Atendendo agora/);
  assert.match(text, /Pausar/);
  assert.match(markup, /data-attendance-assistant="called"/);
  assert.match(text, /Responder tudo O Assistente responde só quando chamado\./);
  assert.match(text, /Quem está atendendo Bia A\. · 2 perguntas abertas Eu T\. · 1 pergunta aberta/);
  assert.doesNotMatch(text, /Caio F\./, "quem nao bate ha 10 min nao aparece");

  const item = (id) => textOf(markup.slice(markup.indexOf(`data-attendance-item="${id}"`), markup.indexOf("</li>", markup.indexOf(`data-attendance-item="${id}"`))));
  assert.match(item("m1"), /Ana S\. Do chat Pediu a equipe Com Bia A\. Respondida pelo Assistente @assistente nao entendi/);
  assert.match(item("m1"), /Assumir Devolver para a fila Passar para/);
  // Legado: a pergunta gravada como anonima antes de 10/11/2026 (D64) continua "Anônima" na fila.
  assert.match(item("q1"), /Anônima Da aba Perguntas O Assistente está respondendo Tem certificado\?/);
  assert.doesNotMatch(item("q1"), /Devolver/, "sem dono nao devolve");
  assert.match(item("q2"), /Com você/);
  assert.doesNotMatch(item("q2"), /Assumir/, "a minha nao tem Assumir");
  assert.equal(count(markup, />Responder</g), 3);
  assert.match(markup, /placeholder="Escreva a resposta"/);

  const ligado = textOf(painel(retrato({ assistant: { aiAvailable: true, envEnabled: true, replyAll: true, settingsEnabled: true } })));
  assert.match(ligado, /O Assistente responde as perguntas novas que ninguém assumiu\./);
  assert.match(textOf(painel(retrato({ me: { online: false, status: "away" } }))), /Atendimento Ausente Atender/);
});

test("painel Atendimento: os avisos de Assistente desligado (ambiente, sem IA, webinario), ninguem atendendo, fila vazia e so leitura", () => {
  assert.match(textOf(painel(retrato({ assistant: { aiAvailable: false, envEnabled: false, replyAll: false, settingsEnabled: true } }))), new RegExp(COPY.card.desligadoNoAmbiente));
  assert.match(textOf(painel(retrato({ assistant: { aiAvailable: false, envEnabled: true, replyAll: false, settingsEnabled: true } }))), /Nenhuma conexão de IA ativa/);
  const desligado = painel(retrato({ assistant: { aiAvailable: true, envEnabled: true, replyAll: false, settingsEnabled: false } }));
  assert.match(textOf(desligado), new RegExp(COPY.console.assistenteDesligado));
  assert.doesNotMatch(desligado, /role="switch"/, "sem Assistente, sem Responder tudo");

  const vazio = textOf(painel(retrato({ attendants: [], queue: [] })));
  assert.match(vazio, new RegExp(COPY.console.ninguemAtendendo));
  assert.match(vazio, new RegExp(COPY.console.semPerguntas));

  const leitura = painel(retrato(), { canAct: false });
  assert.doesNotMatch(textOf(leitura), /Assumir|Devolver|Passar para|Pausar/);
  assert.doesNotMatch(leitura, />Responder</, "sem a caixa de resposta");
  assert.match(leitura, /role="switch"[^>]*disabled=""|disabled=""[^>]*role="switch"/);

  const encerrada = textOf(painel(retrato({ open: false })));
  assert.doesNotMatch(encerrada, /Pausar/, "sessao encerrada: sem Atender / Pausar");
});

test("painel Perguntas do console com as marcas: Respondida pelo Assistente, Pediu a equipe (com a caixa de resposta de volta) e com quem esta", () => {
  const q = (id, extra = {}) => ({ anonymous: false, answerText: null, answeredAt: null, answeredBy: null, answeredLive: false, body: `pergunta ${id}`, createdAt: new Date(NOW).toISOString(), displayName: "Ana S.", id, messageId: null, offsetMs: 0, sessionId: "s1", status: "open", upvotes: 0, userId: "u", ...extra });
  const markup = render(ConsoleQuestions, {
    busyKey: null,
    canAct: true,
    marks: {
      "q-ia": { answerSource: "ai", assignedName: null, assignedTo: null, handoffRequested: true },
      "q-bia": { answerSource: null, assignedName: "Bia A.", assignedTo: BIA, handoffRequested: false }
    },
    onAnswer: async () => true,
    onStatus: noop,
    questions: [q("q-ia", { answerText: "da IA", status: "answered" }), q("q-bia"), q("q-equipe", { answerText: "da equipe", status: "answered" })]
  });
  const bloco = (id) => markup.slice(markup.indexOf(`data-console-question="${id}"`), markup.indexOf("</li>", markup.indexOf(`data-console-question="${id}"`)));
  assert.match(textOf(bloco("q-ia")), /Respondida pelo Assistente Pediu a equipe/);
  assert.match(textOf(bloco("q-ia")), /Responder por escrito/, "o aluno pediu a equipe: a caixa volta");
  assert.match(textOf(bloco("q-bia")), /Com Bia A\./);
  assert.doesNotMatch(textOf(bloco("q-equipe")), /Responder por escrito|Assistente/);
  assert.doesNotMatch(render(ConsoleQuestions, { busyKey: null, canAct: true, onAnswer: async () => true, onStatus: noop, questions: [q("x")] }), /Pediu a equipe/, "sem marcas, como antes");
});

test("painel Perguntas do console com o fio (docs/30 §2.4): as respostas em ordem com o nome, o selo do papel e a lixeira; 'Nova resposta do aluno' quando ele escreveu por ultimo; o Responder so na respondida e so com a acao; o campo da equipe ao abrir", () => {
  const q = (id, extra = {}) => ({ anonymous: false, answerText: null, answeredAt: null, answeredBy: null, answeredLive: false, body: `pergunta ${id}`, createdAt: new Date(NOW).toISOString(), displayName: "Ana S.", id, messageId: null, offsetMs: 0, sessionId: "s1", status: "open", upvotes: 0, userId: "u1", ...extra });
  const r = (id, extra = {}) => ({ anonymous: false, avatarUrl: null, body: `resposta ${id}`, createdAt: new Date(NOW).toISOString(), displayName: "Ana S.", id, questionId: "q", role: "student", sessionId: "s1", userId: "u1", ...extra });
  const props = (extra = {}) => ({
    busyKey: null,
    canAct: true,
    onAnswer: async () => true,
    onDeleteReply: async () => true,
    onReply: async () => true,
    onStatus: noop,
    questions: [
      q("q-espera", { answerText: "da equipe", avatarUrl: "https://exemplo.test/ana.jpg", replies: [r("r1", { avatarUrl: "https://exemplo.test/ana.jpg" }), r("r2", { displayName: "Danilo S.", role: "host", userId: "u-host" }), r("r3")], status: "answered", upvotes: 1 }),
      q("q-ok", { answerText: "da equipe", replies: [r("r4"), r("r5", { displayName: "Bia A.", role: "team", userId: "u-bia" })], status: "answered" }),
      q("q-aberta"),
      q("q-anonima", { anonymous: true, answeredLive: true, displayName: "Aluno 123", replies: [r("r6", { anonymous: true, displayName: "Aluno 123" })], status: "answered" })
    ],
    ...extra
  });
  const markup = render(ConsoleQuestions, props());
  const bloco = (html, id) => {
    const inicio = html.indexOf(`data-console-question="${id}"`);
    const fim = html.indexOf("data-console-question=", inicio + 10);
    return html.slice(inicio, fim === -1 ? undefined : fim);
  };

  // A que espera a equipe: o selo, a marca no item e o topo do quadro junto da aberta (por votos).
  const espera = bloco(markup, "q-espera");
  assert.match(markup, /<li[^>]*data-console-question="q-espera" data-question-awaits-team="" data-question-status="answered"/);
  assert.match(textOf(espera), /Respondida Nova resposta do aluno/);
  assert.deepEqual(Array.from(markup.matchAll(/data-console-question="([^"]+)"/g), (match) => match[1]).slice(0, 2), ["q-espera", "q-aberta"], "o que pede a equipe primeiro");
  // O fio em ordem, cada resposta com quem escreveu; a equipe com o selo do papel; a foto de quem tem.
  assert.deepEqual(Array.from(espera.matchAll(/data-console-reply="([^"]+)" data-reply-role="([^"]+)"/g), (match) => `${match[1]}:${match[2]}`), ["r1:student", "r2:host", "r3:student"]);
  assert.match(espera, /<img[^>]*src="https:\/\/exemplo\.test\/ana\.jpg"/, "a foto de quem perguntou e respondeu");
  assert.match(espera, /Danilo S\.<\/span><span class="[^"]*">Apresentador<\/span>/);
  assert.equal((espera.match(/aria-label="Apagar a resposta de [^"]+"/g) ?? []).length, 3, "a lixeira em cada resposta do fio");
  assert.match(espera, /aria-label="Apagar a resposta de Danilo S\."/);
  // O Responder (tonal quando o aluno espera) antes do Reabrir; o campo so abre no clique.
  assert.match(espera, /<button class="[^"]*\bbg-room-control\b[^"]*" data-console-reply-open="" type="button">Responder<\/button><button[^>]*>Reabrir<\/button>/);
  assert.doesNotMatch(markup, /data-room-reply-field/);

  // A conversada (a equipe por ultimo): sem o selo, o Responder de texto.
  const conversada = bloco(markup, "q-ok");
  assert.doesNotMatch(textOf(conversada), /Nova resposta do aluno/);
  assert.doesNotMatch(conversada, /data-question-awaits-team/);
  assert.match(conversada, /Bia A\.<\/span><span class="[^"]*">Equipe<\/span>/);
  assert.match(conversada, /<button class="[^"]*\bbg-transparent\b[^"]*" data-console-reply-open="" type="button">Responder<\/button>/);
  // A aberta continua com o Responder por escrito, sem o Responder do fio.
  assert.doesNotMatch(bloco(markup, "q-aberta"), /data-console-reply-open/);
  assert.match(textOf(bloco(markup, "q-aberta")), /Responder por escrito/);
  // A anonima (legado: linhas de antes de 10/11/2026, D64): a resposta dela sem nome e sem foto.
  const anonima = bloco(markup, "q-anonima");
  assert.doesNotMatch(anonima, /Aluno 123|<img/);
  assert.equal((anonima.match(/lucide-venetian-mask/g) ?? []).length, 2, "a pergunta e a resposta com a mascara");
  assert.match(anonima, /aria-label="Apagar a resposta de Anônima"/);

  // Sem poder agir, ou sem as acoes do fio (um console de antes), o fio e so de leitura.
  // No replay e na sessao encerrada (docs/30 D160): a resposta por escrito vale, Respondida ao vivo nao aparece.
  const replay = render(ConsoleQuestions, props({ liveAnswer: false }));
  assert.match(textOf(replay), /Responder por escrito Dispensar/, "sem a mesa no ar, nada de marcar como respondida ao vivo");
  assert.match(textOf(render(ConsoleQuestions, props())), /Responder por escrito Respondida ao vivo Dispensar/);

  const leitura = render(ConsoleQuestions, props({ canAct: false }));
  assert.doesNotMatch(leitura, /data-console-reply-open|Apagar a resposta/);
  assert.match(leitura, /data-console-reply="r1"/, "o fio continua na tela");
  assert.doesNotMatch(render(ConsoleQuestions, props({ onDeleteReply: null, onReply: null })), /data-console-reply-open|Apagar a resposta/);

  // "Falar com a equipe" respondido pelo campo de cima depois da ultima fala do aluno: a equipe respondeu, a pergunta
  // sai da fila (sem o selo, sem subir) e o Responder do fio volta ao tom de texto.
  const comDeCima = render(
    ConsoleQuestions,
    props({
      marks: { "q-de-cima": { answerSource: "team", assignedName: null, assignedTo: null, handoffRequested: true } },
      questions: [...props().questions, q("q-de-cima", { answerText: "da equipe", answeredAt: new Date(NOW + 5 * 60_000).toISOString(), replies: [r("r7")], status: "answered" })]
    })
  );
  const deCima = bloco(comDeCima, "q-de-cima");
  assert.doesNotMatch(deCima, /data-question-awaits-team/);
  assert.doesNotMatch(textOf(deCima), /Nova resposta do aluno/);
  assert.match(deCima, /<button class="[^"]*\bbg-transparent\b[^"]*" data-console-reply-open="" type="button">Responder<\/button>/);
  assert.deepEqual(Array.from(comDeCima.matchAll(/data-console-question="([^"]+)"/g), (match) => match[1]).slice(0, 2), ["q-espera", "q-aberta"], "ela nao sobe para o topo");

  // A lixeira da resposta que esta sendo apagada fica desligada (a chave reply:{id} da acao); as outras nao.
  const lixeiras = (html) => Array.from(html.matchAll(/<button[^>]*aria-label="Apagar a resposta de ([^"]+)"[^>]*>/g), (match) => [match[1], /\sdisabled=""/.test(match[0])]);
  assert.deepEqual(
    lixeiras(bloco(render(ConsoleQuestions, props({ busyKey: "reply:r2" })), "q-espera")),
    [
      ["Ana S.", false],
      ["Danilo S.", true],
      ["Ana S.", false]
    ],
    "a lixeira da resposta que esta sendo apagada fica desligada; as outras nao"
  );
});

/* ------------------------------------------------------------------------------------------------
 * O card Assistente do editor
 * ---------------------------------------------------------------------------------------------- */

test("card Assistente: migracao pendente, ambiente desligado, sem conexao de IA e o formulario com as perguntas cadastradas", () => {
  const base = { canWrite: true, disabled: false, webinarId: "w1" };
  assert.match(textOf(render(AssistantCardBody, { ...base, data: { migration: "202610300004", pendingMigration: true } })), /migração 202610300004/);
  assert.equal(textOf(render(AssistantCardBody, { ...base, data: { aiAvailable: true, envEnabled: false, items: [], pendingMigration: false, settings: { enabled: false, replyAllDefault: false } } })), COPY.card.desligadoNoAmbiente);
  assert.equal(textOf(render(AssistantCardBody, { ...base, data: { aiAvailable: false, envEnabled: true, items: [], pendingMigration: false, settings: { enabled: false, replyAllDefault: false } } })), COPY.card.semIa);

  const item = { answer: "R$ 997.", createdAt: "", id: "k1", position: 0, question: "Quanto custa?", updatedAt: "", webinarId: "w1" };
  const form = render(AssistantCardBody, { ...base, data: { aiAvailable: true, envEnabled: true, items: [item], pendingMigration: false, settings: { enabled: true, replyAllDefault: false } } });
  const text = textOf(form);
  for (const label of [COPY.card.ligar, COPY.card.responderTudoPadrao, COPY.card.responderTudoDica, COPY.card.perguntasERespostas, COPY.card.adicionar, COPY.card.salvar, "1 de 100", "Pergunta 1"]) {
    assert.ok(text.includes(label), label);
  }
  assert.match(form, /value="Quanto custa\?"/);
  assert.match(form, />R\$ 997\.<\/textarea>/);
  assert.match(form, /role="switch"[^>]*aria-checked="true"|aria-checked="true"[^>]*role="switch"/);

  const leitura = render(AssistantCardBody, { ...base, canWrite: false, data: { aiAvailable: true, envEnabled: true, items: [item], pendingMigration: false, settings: { enabled: true, replyAllDefault: false } } });
  assert.match(textOf(leitura), new RegExp(COPY.card.somenteLeitura));
  assert.ok(count(leitura, /disabled=""/g) >= 5, "quem so le ve tudo desligado");
});

test("o formulario do card: acrescentar ate o limite, tirar, o que vai para o salvar (sem linhas vazias) e os erros do zod por linha", () => {
  let form = editorModel.assistantFormOf({ enabled: false, replyAllDefault: true }, []);
  form = editorModel.addKnowledge(form);
  form = editorModel.addKnowledge(form);
  const [primeira, segunda] = form.items;
  form = editorModel.updateKnowledge(form, segunda.key, { answer: " Sim. ", question: " Tem certificado? " });
  assert.deepEqual(editorModel.assistantSaveInput(form, "w1"), {
    items: [{ answer: "Sim.", id: null, question: "Tem certificado?" }],
    settings: { enabled: false, replyAllDefault: true },
    webinarId: "w1"
  });
  assert.deepEqual(editorModel.knowledgeErrorsOf(form, { "items.0.question": ["curta"], settings: ["x"] }), { [segunda.key]: { question: "curta" } });
  assert.equal(editorModel.removeKnowledge(form, primeira.key).items.length, 1);
  const cheio = { ...form, items: Array.from({ length: 100 }, (_, index) => ({ answer: "a", id: null, key: `k${index}`, question: "qq" })) };
  assert.equal(editorModel.canAddKnowledge(cheio), false);
  assert.equal(editorModel.addKnowledge(cheio), cheio);
  assert.equal(editorModel.assistantCardNotice({ aiAvailable: true, envEnabled: false }), "env");
  assert.equal(editorModel.assistantCardNotice({ aiAvailable: false, envEnabled: true }), "ai");
  assert.equal(editorModel.assistantCardNotice({ aiAvailable: true, envEnabled: true }), null);
});

test("as frases dos arquivos novos vem de WEBINAR_COPY: nenhum texto com acento no codigo (so nas frases)", () => {
  const arquivos = [
    "src/components/member/webinars/room/assistant/assistant-handoff.tsx",
    "src/components/member/webinars/room/assistant/assistant-hint.tsx",
    "src/components/member/webinars/room/assistant/use-room-assistant.ts",
    "src/components/member/webinars/room/assistant/assistant-api.ts",
    "src/components/admin/v2/communication/webinars/assistant/attendance-panel.tsx",
    "src/components/admin/v2/communication/webinars/assistant/assistant-editor-form.tsx",
    "src/components/admin/v2/communication/webinars/assistant/assistant-editor-model.ts",
    "src/components/admin/v2/communication/webinars/assistant-card.tsx",
    "src/components/admin/v2/communication/webinars/session-console/console-attendance.tsx",
    "src/server/webinars/assistant.ts",
    "src/server/webinars/assistant-model.ts",
    "src/server/webinars/assistant-queries.ts",
    "src/server/webinars/assistant-actions.ts",
    "src/server/webinars/assistant-provider.ts",
    "src/app/api/webinars/[id]/assistant/route.ts",
    "src/app/api/webinars/[id]/handoff/route.ts"
  ];
  for (const arquivo of arquivos) {
    const fonte = readFileSync(new URL(`../${arquivo}`, import.meta.url), "utf8");
    assert.doesNotMatch(fonte, /[áéíóúâêôãõçÁÉÍÓÚÂÊÔÃÕÇ]/, `${arquivo}: frase com acento fora de webinar-copy`);
  }
});
