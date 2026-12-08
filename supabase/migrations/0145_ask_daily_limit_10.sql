-- PLUKA — Demander à PLUKA : 10 questions par 24 h
-- Référence : migration 0138 ; 02_DATA_MODEL (Demander à PLUKA) ; décision du
-- 2026-12-08.
--
-- La limite posée en 0138 (30 questions par 24 h glissantes) passe à 10 : un
-- garde-fou de coût de l'IA, identique pour toutes les formules — ce n'est pas
-- une règle commerciale, aucune formule ne la relève. Seule la limite change ;
-- les droits d'exécution de la fonction restent ceux de 0138.

begin;

create or replace function public.ask_pluka(
  p_participant_race_id uuid,
  p_conversation_id uuid,
  p_question text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_question text := btrim(coalesce(p_question, ''));
  v_conversation uuid := p_conversation_id;
  v_message uuid;
begin
  if v_user is null or not exists (
    select 1 from public.participant_races p
    where p.id = p_participant_race_id and p.user_id = v_user
  ) then
    raise exception 'participation inaccessible' using errcode = '42501';
  end if;
  if length(v_question) < 2 or length(v_question) > 500 then
    raise exception 'ASK_QUESTION_LENGTH' using errcode = '22023';
  end if;

  -- Garde-fou de coût, pas une règle commerciale : 10 questions par 24 h
  -- glissantes, toutes courses confondues, pour toutes les formules (0145).
  if (
    select count(*) from public.pluka_messages m
    join public.pluka_conversations c on c.id = m.conversation_id
    where c.user_id = v_user and m.role = 'user' and m.created_at > now() - interval '24 hours'
  ) >= 10 then
    raise exception 'ASK_DAILY_LIMIT' using errcode = '55000';
  end if;

  if v_conversation is null then
    insert into public.pluka_conversations (user_id, participant_race_id, title)
    values (v_user, p_participant_race_id, left(v_question, 80))
    returning id into v_conversation;
  else
    perform 1 from public.pluka_conversations c
    where c.id = v_conversation and c.user_id = v_user
      and c.participant_race_id = p_participant_race_id
    for update;
    if not found then
      raise exception 'conversation inaccessible' using errcode = '42501';
    end if;
    -- Une question à la fois : la suivante attend la réponse de la précédente.
    if exists (
      select 1 from public.pluka_messages m
      where m.conversation_id = v_conversation and m.answer_status = 'pending'
    ) then
      raise exception 'ASK_PENDING' using errcode = '55000';
    end if;
    update public.pluka_conversations set updated_at = now() where id = v_conversation;
  end if;

  insert into public.pluka_messages (conversation_id, role, content, answer_status)
  values (v_conversation, 'user', v_question, 'pending')
  returning id into v_message;

  insert into private.outbox_events
    (event_type, aggregate_type, aggregate_id, payload, idempotency_key)
  values (
    'ask.answer', 'pluka_message', v_message,
    jsonb_build_object('messageId', v_message, 'idempotencyKey', 'ask.answer:' || v_message::text),
    'ask.answer:' || v_message::text
  );

  return jsonb_build_object('conversationId', v_conversation, 'messageId', v_message);
end;
$$;

comment on function public.ask_pluka(uuid, uuid, text) is
  'Demander à PLUKA (0138, limite 0145) : le propriétaire d''une participation pose une question ; conversation créée au besoin, une question en attente à la fois, 10 questions par 24 h glissantes, réponse par le worker.';

commit;
