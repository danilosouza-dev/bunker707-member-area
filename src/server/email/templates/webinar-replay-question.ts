// E-mail "Pergunta nova no replay" (docs/30 D160, 12/12/2026): um aluno fez uma pergunta assistindo ao replay, quando
// ninguem da equipe esta na sala. Vai para quem apresenta a live (sem ele, quem criou o webinario), com o nome de quem
// perguntou, a pergunta e o botao para o console ja nas Perguntas do replay. No maximo um por hora por replay
// (replayQuestionEmailKey): a conta de e-mail e a mesma dos avisos dos alunos. Modulo puro: quem enfileira e
// src/server/webinars/replay-question-notice.ts; tests/webinarios-pergunta-no-replay.test.mjs chama o render direto.

import { WEBINAR_COPY } from "../../../lib/webinar-copy";
import { idempotencyKeyOf } from "../outbox-rules";
import { renderEmailHtml, renderEmailText, type EmailContent } from "./layout";

export type WebinarReplayQuestionEmailInput = {
  /** O nome com que o aluno aparece na sala (primeiro nome e a inicial do sobrenome). */
  askedBy: string;
  /** Endereco completo do console nas Perguntas do replay (origem publica + webinarReplayQuestionsHref). */
  link: string;
  question: string;
  title: string;
};

/** Quanto tempo um e-mail vale para o mesmo replay: as perguntas seguintes dessa hora ficam para o console. */
export const REPLAY_QUESTION_EMAIL_WINDOW_MS = 60 * 60_000;

/** Uma vez por replay e por hora cheia (a chave unica da fila segura a repeticao). */
export function replayQuestionEmailKey(sessionId: string, nowMs: number) {
  return idempotencyKeyOf("webinar", "replay_question", sessionId, Math.floor(nowMs / REPLAY_QUESTION_EMAIL_WINDOW_MS));
}

/** A pergunta entra numa citacao curta: uma linha so (o texto do aluno tem ate 1000 caracteres). */
export function replayQuestionExcerpt(question: string | null | undefined): string {
  const text = (question ?? "").replace(/\s+/g, " ").trim();
  return text.length > 300 ? `${text.slice(0, 299)}…` : text;
}

export function webinarReplayQuestionEmailContent(input: WebinarReplayQuestionEmailInput): EmailContent {
  return {
    blocks: [
      { text: WEBINAR_COPY.email.perguntaReplayCorpo(input.askedBy, input.title), type: "paragraph" },
      { text: `“${replayQuestionExcerpt(input.question)}”`, type: "paragraph" },
      { label: WEBINAR_COPY.email.perguntaReplayBotao, type: "button", url: input.link },
      { text: WEBINAR_COPY.email.perguntaReplayDepois, type: "note" }
    ],
    footer: WEBINAR_COPY.email.perguntaReplayRodape,
    heading: WEBINAR_COPY.email.perguntaReplayAssunto(input.title)
  };
}

export function renderWebinarReplayQuestionEmail(input: WebinarReplayQuestionEmailInput) {
  const content = webinarReplayQuestionEmailContent(input);

  return { html: renderEmailHtml(content), subject: WEBINAR_COPY.email.perguntaReplayAssunto(input.title), text: renderEmailText(content) };
}
