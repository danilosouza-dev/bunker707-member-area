import "server-only";

// A pergunta feita no replay avisa a equipe (docs/30 D160, 12/12/2026; pedido do produtor: "se ele fizer uma pergunta e
// não for respondida, não valeu a pena"). No replay ninguem esta na mesa: quem apresenta a live (sem ele, quem criou o
// webinario) recebe um e-mail com a pergunta e o botao para o console ja nas Perguntas do replay, no maximo um por hora
// por replay; as perguntas seguintes dessa hora aparecem no console e no cartao da Visao geral. So o replay de um
// webinario publicado. Nunca lanca: a pergunta ja foi gravada e respondida ao aluno (a rota chama depois da resposta).

import { describeError } from "../communications/db";
import { enqueueEmail } from "../email/outbox";
import type { EmailKind } from "../email/outbox-rules";
import { renderWebinarReplayQuestionEmail, replayQuestionEmailKey } from "../email/templates/webinar-replay-question";
import { resolveEmailSiteOrigin } from "../email/transactional";
import { fetchProfilesByIds } from "../students/store";
import { assertNoDbError, type WebinarsDb } from "./db";
import { webinarReplayQuestionsHref } from "./editor-model";
import type { WebinarSession } from "./model";
import { fetchWebinarRow } from "./store";

export const REPLAY_QUESTION_EMAIL_KIND: EmailKind = "webinar_replay_question";

export type ReplayQuestionNoticeInput = {
  /** O nome com que o aluno aparece na sala. */
  askedBy: string;
  body: string;
  now: Date;
  questionId: string;
  session: Pick<WebinarSession, "id" | "kind" | "webinarId">;
};

/** Devolve se um e-mail entrou na fila (falso fora do replay, sem destinatario, ou com o aviso desta hora ja enviado). */
export async function queueReplayQuestionNotice(db: WebinarsDb, input: ReplayQuestionNoticeInput): Promise<boolean> {
  if (input.session.kind !== "replay") {
    return false;
  }

  try {
    const webinar = await fetchWebinarRow(db, input.session.webinarId);

    if (!webinar || webinar.status !== "published" || webinar.cancelled_at) {
      return false;
    }

    const candidates = [...new Set([webinar.host_user_id, webinar.created_by].filter((id): id is string => Boolean(id)))];
    const profiles = candidates.length > 0 ? await fetchProfilesByIds(db, candidates) : [];
    const recipient = candidates
      .map((id) => ({ email: profiles.find((profile) => profile.id === id)?.email?.trim() ?? "", id }))
      .find((candidate) => candidate.email.length > 0);

    if (!recipient) {
      console.warn(`[webinarios] pergunta no replay ${input.session.id}: o webinario ${webinar.id} nao tem Apresentador nem autor com e-mail; a pergunta fica so no console.`);
      return false;
    }

    const rendered = renderWebinarReplayQuestionEmail({
      askedBy: input.askedBy,
      link: `${resolveEmailSiteOrigin(null)}${webinarReplayQuestionsHref(webinar.id)}`,
      question: input.body,
      title: webinar.title
    });
    const { duplicate } = await enqueueEmail(db, {
      html: rendered.html,
      idempotencyKey: replayQuestionEmailKey(input.session.id, input.now.getTime()),
      kind: REPLAY_QUESTION_EMAIL_KIND,
      metadata: { question_id: input.questionId, session_id: input.session.id, webinar_id: webinar.id },
      subject: rendered.subject,
      text: rendered.text,
      to: recipient.email,
      userId: recipient.id
    });

    return !duplicate;
  } catch (error) {
    console.error(`[webinarios] aviso da pergunta no replay (${input.questionId}) nao enviado: ${describeError(error)}`);
    return false;
  }
}

/* ------------------------------------------------------------------------------------------------
 * O que espera resposta (o cartao da Visao geral do admin)
 * ---------------------------------------------------------------------------------------------- */

export type OpenReplayQuestions = {
  count: number;
  /** O webinario, quando todas as perguntas abertas sao do mesmo replay (o cartao leva direto ao console dele). */
  webinarId: string | null;
};

const REPLAY_SESSIONS_MAX = 1000;
const OPEN_QUESTIONS_MAX = 500;

/**
 * As perguntas de alunos ainda abertas nos replays de webinarios publicados (nem respondidas nem dispensadas). Tres
 * leituras simples, sem funcao no banco: os replays, as perguntas abertas deles e os webinarios que continuam no ar.
 */
export async function countOpenReplayQuestions(db: WebinarsDb): Promise<OpenReplayQuestions> {
  const sessions = await db.from("webinar_sessions").select("id, webinar_id").eq("kind", "replay").neq("status", "cancelled").limit(REPLAY_SESSIONS_MAX);
  assertNoDbError(sessions.error, "Webinarios: replays com perguntas");
  const replays = (sessions.data ?? []) as { id: string; webinar_id: string }[];

  if (replays.length === 0) {
    return { count: 0, webinarId: null };
  }

  const questions = await db
    .from("webinar_questions")
    .select("session_id")
    .in("session_id", replays.map((session) => session.id))
    .eq("status", "open")
    .is("deleted_at", null)
    .limit(OPEN_QUESTIONS_MAX);
  assertNoDbError(questions.error, "Webinarios: perguntas abertas nos replays");
  const webinarOf = new Map(replays.map((session) => [session.id, session.webinar_id]));
  const asked = ((questions.data ?? []) as { session_id: string }[]).map((row) => webinarOf.get(row.session_id)).filter((id): id is string => Boolean(id));

  if (asked.length === 0) {
    return { count: 0, webinarId: null };
  }

  const webinars = await db.from("webinars").select("id").in("id", [...new Set(asked)]).eq("status", "published").is("cancelled_at", null).is("deleted_at", null);
  assertNoDbError(webinars.error, "Webinarios: webinarios dos replays");
  const onAir = new Set(((webinars.data ?? []) as { id: string }[]).map((row) => row.id));
  const waiting = asked.filter((id) => onAir.has(id));
  const distinct = [...new Set(waiting)];

  return { count: waiting.length, webinarId: distinct.length === 1 ? distinct[0] : null };
}
