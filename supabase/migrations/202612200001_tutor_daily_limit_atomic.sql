-- Limite de perguntas de IA por aluno em 24 horas, conferido no banco.
--
-- Ate aqui o Tutor IA contava as perguntas das ultimas 24 horas no app, ANTES de gravar a pergunta, e
-- esta funcao travava so a linha da conversa. Pedidos em paralelo em conversas diferentes do mesmo
-- aluno (uma por aula) passavam todos pela contagem e o aluno estourava o limite. A IA Diretor ja
-- contava e gravava na mesma transacao, com uma trava por aluno, mas o Tutor nao pegava essa trava:
-- perguntas do Tutor em paralelo com as da IA Diretor tambem passavam.
--
-- Agora o Tutor conta e grava na mesma transacao, sob a MESMA trava por aluno da IA Diretor
-- ('platform-guide-user:<aluno>', de start_platform_guide_question_atomic). Os dois agentes dividem o
-- mesmo limite e a mesma fila: cada pergunta nova de um aluno espera a anterior dele terminar de
-- gravar, em qualquer conversa, e alunos diferentes nao esperam uns pelos outros.
--
-- O limite continua sendo o da politica do provedor (ai_provider_configs.daily_question_limit), lido
-- aqui dentro: a assinatura nao muda, entao a migracao pode entrar antes ou depois do app novo.
create or replace function public.start_tutor_question_atomic(
  p_client_request_id uuid,
  p_connection_id uuid,
  p_conversation_id uuid,
  p_model text,
  p_provider text,
  p_question text,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  assistant_message_id uuid;
  conversation_lesson_id text;
  daily_question_count integer;
  policy_daily_limit integer;
  duplicate_message_id uuid;
  pending_message_id uuid;
begin
  if p_client_request_id is null
    or p_conversation_id is null
    or p_user_id is null then
    raise exception 'Identificadores da pergunta invalidos.';
  end if;

  select conversation.lesson_id
  into conversation_lesson_id
  from public.ai_conversations conversation
  where conversation.id = p_conversation_id
    and conversation.user_id = p_user_id
    and conversation.agent_type = 'lesson_tutor'
    and conversation.student_deleted_at is null
  for update;

  if not found then
    raise exception 'Conversa nao encontrada.';
  end if;

  if conversation_lesson_id is null then
    raise exception 'Esta aula nao esta mais disponivel para novas perguntas.';
  end if;

  update public.ai_messages
  set body = 'Nao consegui concluir esta resposta. Tente novamente em alguns instantes.',
      status = 'failed',
      error_code = 'generation_timeout'
  where conversation_id = p_conversation_id
    and user_id = p_user_id
    and role = 'assistant'
    and status = 'pending'
    and created_at <= clock_timestamp() - interval '90 seconds';

  select message.id
  into duplicate_message_id
  from public.ai_messages message
  where message.conversation_id = p_conversation_id
    and message.user_id = p_user_id
    and message.role = 'user'
    and message.client_request_id = p_client_request_id
  limit 1;

  if duplicate_message_id is not null then
    return jsonb_build_object('state', 'duplicate');
  end if;

  select message.id
  into pending_message_id
  from public.ai_messages message
  where message.conversation_id = p_conversation_id
    and message.user_id = p_user_id
    and message.role = 'assistant'
    and message.status = 'pending'
  order by message.created_at asc, message.id asc
  limit 1
  for update;

  if pending_message_id is not null then
    return jsonb_build_object(
      'state', 'pending',
      'assistantMessageId', pending_message_id
    );
  end if;

  if p_connection_id is null then
    raise exception 'Conexao de IA invalida.';
  end if;

  if p_provider is null or p_provider not in ('gemini', 'openai', 'anthropic') then
    raise exception 'Provedor de IA invalido.';
  end if;

  if p_model is null
    or char_length(trim(p_model)) < 1
    or char_length(trim(p_model)) > 160 then
    raise exception 'Modelo de IA invalido.';
  end if;

  if p_question is null
    or char_length(trim(p_question)) < 1
    or char_length(trim(p_question)) > 20000 then
    raise exception 'Pergunta invalida.';
  end if;

  perform 1
  from public.ai_provider_connections connection
  where connection.id = p_connection_id
    and connection.provider = p_provider
    and connection.deleted_at is null
    and connection.status = 'active'
    and (
      connection.cooldown_until is null
      or connection.cooldown_until <= clock_timestamp()
    );

  if not found then
    raise exception 'Conexao de IA nao encontrada.';
  end if;

  -- O limite e o da politica do provedor que vai responder (o mesmo que o app usa), nunca um valor
  -- fixo aqui.
  select config.daily_question_limit
  into policy_daily_limit
  from public.ai_provider_configs config
  where config.provider = p_provider;

  if policy_daily_limit is null then
    raise exception 'Politica de IA nao encontrada.';
  end if;

  -- A mesma chave de start_platform_guide_question_atomic: uma fila so por aluno para o Tutor e a IA
  -- Diretor. A trava vale ate o fim da transacao, entao a contagem abaixo ja enxerga a pergunta que
  -- outro pedido do mesmo aluno acabou de gravar.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('platform-guide-user:' || p_user_id::text, 0)
  );

  select count(*)::integer
  into daily_question_count
  from public.ai_messages message
  where message.user_id = p_user_id
    and message.role = 'user'
    and message.created_at >= clock_timestamp() - interval '24 hours';

  if daily_question_count >= policy_daily_limit then
    raise exception 'Limite diario de IA atingido.';
  end if;

  insert into public.ai_messages (
    conversation_id,
    user_id,
    role,
    body,
    status,
    citations,
    client_request_id
  ) values (
    p_conversation_id,
    p_user_id,
    'user',
    trim(p_question),
    'completed',
    '[]'::jsonb,
    p_client_request_id
  );

  insert into public.ai_messages (
    conversation_id,
    user_id,
    role,
    body,
    status,
    citations,
    provider,
    model,
    connection_id
  ) values (
    p_conversation_id,
    p_user_id,
    'assistant',
    'Gerando resposta...',
    'pending',
    '[]'::jsonb,
    p_provider,
    trim(p_model),
    p_connection_id
  )
  returning id into assistant_message_id;

  return jsonb_build_object(
    'state', 'created',
    'assistantMessageId', assistant_message_id
  );
end;
$$;

revoke all on function public.start_tutor_question_atomic(
  uuid, uuid, uuid, text, text, text, uuid
) from public, anon, authenticated;
grant execute on function public.start_tutor_question_atomic(
  uuid, uuid, uuid, text, text, text, uuid
) to service_role;
