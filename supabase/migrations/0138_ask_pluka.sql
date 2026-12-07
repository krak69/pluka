-- PLUKA — Demander à PLUKA, tranche 1 : les informations de la course
-- Référence : 00_PRODUCT_SPEC §22 ; 01_ARCHITECTURE §19, §22 ; 02_DATA_MODEL §22 ;
-- 03_PRIVACY_RLS §63, §64, §124 ; 04_ENTITLEMENTS §84 ; 05_ROUTES_FLOWS §12.7 ;
-- SOURCES_EXTRACTION §47 à §49 ; ACCEPTANCE AC-ASK-01 à 06.
--
-- Le coureur pose une question sur sa course. La question est écrite par une
-- fonction serveur, avec un événement d'outbox ; le worker, seul à parler au
-- fournisseur d'IA, lit les preuves autorisées (faits publiés d'abord, puis
-- extraits des sources de la course), répond ou dit qu'il n'a pas trouvé, et
-- enregistre les sources citées. Le coureur relit sa conversation par une
-- fonction qui reconstruit les citations. L'organisation ne lit rien.
--
-- Tranche 1 : informations de course seulement, pour toutes les formules
-- (04 §84, « Free : infos course »). Le contexte personnel premium (Plan,
-- Conditions J-14, Assistance) viendra ensuite.

begin;

-- ------------------------------------------------------------
-- 1. Messages : l'état de la question, la réponse et sa trace
-- ------------------------------------------------------------

alter table public.pluka_messages
  -- Sur la question : en attente, puis le sort de sa réponse.
  add column answer_status text
    check (answer_status is null or answer_status in ('pending', 'answered', 'not_found', 'unavailable')),
  -- Sur la réponse : la question à laquelle elle répond.
  add column reply_to_message_id uuid references public.pluka_messages(id) on delete cascade,
  -- Mesure du coût et audit (01_ARCHITECTURE §34.3, SOURCES_EXTRACTION §26).
  add column ai_model text,
  add column prompt_version text,
  add column input_tokens integer check (input_tokens is null or input_tokens >= 0),
  add column output_tokens integer check (output_tokens is null or output_tokens >= 0),
  -- Seule une question porte un statut ; une question d'avant 0138 n'en a pas.
  add constraint pluka_messages_answer_status_role
    check (answer_status is null or role = 'user'),
  add constraint pluka_messages_reply_role
    check (reply_to_message_id is null or role = 'assistant');

create unique index ux_pluka_messages_reply
  on public.pluka_messages (reply_to_message_id) where reply_to_message_id is not null;
create index ix_pluka_messages_conversation
  on public.pluka_messages (conversation_id, created_at);
create index ix_pluka_conversations_participation
  on public.pluka_conversations (participant_race_id, updated_at desc);

alter table public.pluka_answer_sources
  -- L'extrait cité, quand la preuve venait d'un passage de source.
  add column source_chunk_id uuid references private.source_chunks(id) on delete set null;

-- Les écritures passent par les fonctions ci-dessous (AGENTS §27). La
-- conversation reste lisible et supprimable par son propriétaire (0005).
revoke insert, update on public.pluka_conversations from authenticated;

-- ------------------------------------------------------------
-- 2. File dédiée : une réponse attendue ne patiente pas derrière une extraction
-- ------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pgmq.list_queues() where queue_name = 'pluka_ask') then
    perform pgmq.create('pluka_ask');
  end if;
end
$$;

create or replace function private.dispatch_outbox_events(p_limit integer default 50)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
  v_queue text;
  v_dispatched integer := 0;
begin
  for v_event in
    select id, event_type, payload
    from private.outbox_events
    where status = 'pending' and available_at <= now()
    order by created_at
    limit p_limit
    for update skip locked
  loop
    -- Groupement par domaine, pas une queue par type de job (0002). Toute
    -- redéfinition future doit garder ces lignes : le test pgTAP 23 les
    -- vérifie une à une.
    v_queue := case
      when v_event.event_type like 'gpx.%' then 'pluka_geo'
      -- Le référentiel de parcours nourrit le même prétraitement que le GPX (0025).
      when v_event.event_type like 'course.%' then 'pluka_geo'
      when v_event.event_type like 'source.%' then 'pluka_sources'
      -- §44 : un changement de course descend vers les objets dépendants (0014).
      when v_event.event_type like 'race.%' then 'pluka_plan'
      -- §46 et 0033 : notifications et invitations d'équipe (0015).
      when v_event.event_type like 'email.%' then 'pluka_email'
      -- §28.1 : le webhook de paiement, vérifié et appliqué par le worker (0089).
      when v_event.event_type like 'billing.%' then 'pluka_billing'
      -- WEATHER_CONDITIONS §88 : les prévisions, hors de toute requête (0113).
      when v_event.event_type like 'weather.%' then 'pluka_weather'
      -- RACE_INTELLIGENCE §142 : le calcul agrégé, dans la file prévue en 0002 (0132).
      when v_event.event_type like 'race-intelligence.%' then 'pluka_insights'
      -- 00 §22 : une question attend sa réponse, dans sa propre file (0138).
      when v_event.event_type like 'ask.%' then 'pluka_ask'
      else null
    end;

    if v_queue is null then
      -- Un événement sans destination n'est pas une panne du dispatcher :
      -- il est marqué et laissé visible, plutôt que réessayé en boucle.
      update private.outbox_events
      set status = 'failed',
          attempts = attempts + 1,
          last_error = 'aucune queue pour ' || v_event.event_type
      where id = v_event.id;
      continue;
    end if;

    perform pgmq.send(v_queue, v_event.payload);

    update private.outbox_events
    set status = 'published', published_at = now(), attempts = attempts + 1
    where id = v_event.id;

    v_dispatched := v_dispatched + 1;
  end loop;

  return v_dispatched;
end;
$$;

-- ------------------------------------------------------------
-- 3. Poser une question
-- ------------------------------------------------------------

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

  -- Garde-fou de coût, pas une règle commerciale : 30 questions par 24 h
  -- glissantes, toutes courses confondues (décision à confirmer, 0138).
  if (
    select count(*) from public.pluka_messages m
    join public.pluka_conversations c on c.id = m.conversation_id
    where c.user_id = v_user and m.role = 'user' and m.created_at > now() - interval '24 hours'
  ) >= 30 then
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
  'Demander à PLUKA (0138) : le propriétaire d''une participation pose une question ; conversation créée au besoin, une question en attente à la fois, réponse par le worker.';

-- ------------------------------------------------------------
-- 4. Relire une conversation, citations reconstruites
-- ------------------------------------------------------------

create or replace function public.ask_pluka_conversation(
  p_participant_race_id uuid,
  p_conversation_id uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_conversation public.pluka_conversations%rowtype;
begin
  if v_user is null or not exists (
    select 1 from public.participant_races p
    where p.id = p_participant_race_id and p.user_id = v_user
  ) then
    raise exception 'participation inaccessible' using errcode = '42501';
  end if;

  -- Sans identifiant : la conversation la plus récente de cette course.
  select * into v_conversation
  from public.pluka_conversations c
  where c.user_id = v_user and c.participant_race_id = p_participant_race_id
    and (p_conversation_id is null or c.id = p_conversation_id)
  order by c.updated_at desc, c.id
  limit 1;

  if v_conversation.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_conversation.id,
    'title', v_conversation.title,
    'updatedAt', v_conversation.updated_at,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'role', m.role,
        'content', m.content,
        'answerStatus', m.answer_status,
        'replyToMessageId', m.reply_to_message_id,
        'createdAt', m.created_at,
        'citations', coalesce((
          select jsonb_agg(jsonb_build_object(
            'sourceType', s.source_type,
            'title', s.title,
            'url', s.url,
            'declaredPublishedAt', s.declared_published_at,
            'retrievedAt', sn.retrieved_at,
            'pageStart', coalesce(ch.page_start, fs.page_start),
            'pageEnd', coalesce(ch.page_end, fs.page_end),
            'sectionLabel', coalesce(ch.section_label, fs.article_label, fs.section_label),
            'excerpt', fs.excerpt,
            'trustLevel', v.trust_level)
            order by a.citation_order, a.id)
          from public.pluka_answer_sources a
          left join public.race_fact_versions v on v.id = a.fact_version_id
          left join lateral (
            select f.* from public.fact_sources f
            where f.fact_version_id = a.fact_version_id
            order by f.is_primary desc, f.created_at
            limit 1
          ) fs on true
          left join private.source_chunks ch on ch.id = a.source_chunk_id
          left join public.sources s on s.id = coalesce(a.source_id, fs.source_id)
          left join public.source_snapshots sn on sn.id = coalesce(a.source_snapshot_id, fs.source_snapshot_id)
          where a.message_id = m.id), '[]'::jsonb))
        order by m.created_at, m.role desc, m.id)
      from public.pluka_messages m
      where m.conversation_id = v_conversation.id), '[]'::jsonb),
    'conversations', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'updatedAt', c.updated_at)
        order by c.updated_at desc, c.id)
      from (
        select c.* from public.pluka_conversations c
        where c.user_id = v_user and c.participant_race_id = p_participant_race_id
        order by c.updated_at desc, c.id
        limit 20
      ) c), '[]'::jsonb)
  );
end;
$$;

comment on function public.ask_pluka_conversation(uuid, uuid) is
  'Demander à PLUKA (0138) : une conversation du propriétaire (la plus récente par défaut), ses messages et leurs citations, et la liste de ses conversations pour cette course.';

-- ------------------------------------------------------------
-- 5. Le worker : les preuves autorisées, puis la réponse
-- ------------------------------------------------------------

create or replace function public.worker_ask_context(p_message_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_message public.pluka_messages%rowtype;
  v_race public.races%rowtype;
  v_edition uuid;
  v_query tsquery;
begin
  select * into v_message from public.pluka_messages where id = p_message_id and role = 'user';
  if not found then
    return null;
  end if;

  select r.* into v_race
  from public.pluka_conversations c
  join public.participant_races p on p.id = c.participant_race_id
  join public.races r on r.id = p.race_id
  where c.id = v_message.conversation_id;
  if v_race.id is null then
    return null;
  end if;
  v_edition := v_race.edition_id;

  -- Une question en langage courant : n'importe lequel de ses mots compte.
  select to_tsquery('french', string_agg(quote_literal(lexeme), ' | '))
  into v_query
  from unnest(tsvector_to_array(to_tsvector('french', v_message.content))) lexeme;

  return jsonb_build_object(
    'messageId', v_message.id,
    'answerStatus', v_message.answer_status,
    'question', v_message.content,
    'race', jsonb_build_object(
      'id', v_race.id, 'name', v_race.name, 'distanceKm', v_race.distance_km,
      'startDatetime', v_race.start_datetime, 'timezone', v_race.timezone),
    -- 1. Les faits publiés de la course, version courante (§48).
    'facts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'factVersionId', v.id,
        'category', f.category,
        'factKey', f.fact_key,
        'value', coalesce(v.value_text,
          case when v.value_number is null then null
               else trim(v.value_number::text || ' ' || coalesce(v.unit, '')) end,
          v.value_json::text),
        'trustLevel', v.trust_level,
        'publishedAt', v.published_at)
        order by f.category, f.fact_key)
      from public.race_facts f
      join public.race_fact_versions v on v.id = f.current_version_id
      where f.race_id = v_race.id and f.archived_at is null
        and v.workflow_status = 'published'), '[]'::jsonb),
    -- 2. Les passages des sources de la course qui partagent un mot avec la question.
    'chunks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'chunkId', x.id, 'sourceId', x.source_id, 'sourceSnapshotId', x.source_snapshot_id,
        'sourceTitle', x.title, 'pageStart', x.page_start, 'pageEnd', x.page_end,
        'sectionLabel', x.section_label, 'content', x.content)
        order by x.rank desc, x.id)
      from (
        select ch.id, s.id as source_id, ch.source_snapshot_id, s.title, ch.page_start,
               ch.page_end, ch.section_label, ch.content,
               ts_rank(to_tsvector('french', ch.content), v_query) as rank
        from private.source_chunks ch
        join public.sources s on s.current_snapshot_id = ch.source_snapshot_id
        join public.editions ed on ed.id = s.edition_id
        join public.events e on e.id = ed.event_id
        where v_query is not null
          and s.edition_id = v_edition
          and s.status = 'ready'
          and ed.status in ('published', 'completed')
          and e.status = 'published'
          and (
            not exists (select 1 from public.source_race_scopes sc where sc.source_id = s.id)
            or exists (select 1 from public.source_race_scopes sc
                       where sc.source_id = s.id and sc.race_id = v_race.id)
          )
          and to_tsvector('french', ch.content) @@ v_query
        order by rank desc, ch.id
        limit 6
      ) x), '[]'::jsonb)
  );
end;
$$;

comment on function public.worker_ask_context(uuid) is
  'Demander à PLUKA (0138) : la question et ses preuves autorisées — faits publiés de la course, puis au plus six passages des sources prêtes de son édition publiée. service_role.';

create or replace function public.worker_record_ask_answer(
  p_message_id uuid,
  p_status text,
  p_content text,
  p_citations jsonb,
  p_ai_model text,
  p_prompt_version text,
  p_input_tokens integer,
  p_output_tokens integer
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_question public.pluka_messages%rowtype;
  v_race uuid;
  v_answer uuid;
  v_citation jsonb;
  v_order smallint := 0;
begin
  if p_status not in ('answered', 'not_found', 'unavailable') then
    raise exception 'ASK_STATUS_INVALID' using errcode = '22023';
  end if;

  select * into v_question from public.pluka_messages
  where id = p_message_id and role = 'user'
  for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  -- Un nouvel essai après une réponse déjà écrite ne la double pas.
  if v_question.answer_status is distinct from 'pending' then
    return jsonb_build_object('messageId', (
      select id from public.pluka_messages where reply_to_message_id = p_message_id), 'created', false);
  end if;

  select p.race_id into v_race
  from public.pluka_conversations c
  join public.participant_races p on p.id = c.participant_race_id
  where c.id = v_question.conversation_id;

  insert into public.pluka_messages (
    conversation_id, role, content, reply_to_message_id, ai_model, prompt_version,
    input_tokens, output_tokens
  ) values (
    v_question.conversation_id, 'assistant', p_content, p_message_id, p_ai_model,
    p_prompt_version, p_input_tokens, p_output_tokens
  )
  returning id into v_answer;

  if p_status = 'answered' then
    for v_citation in select * from jsonb_array_elements(coalesce(p_citations, '[]'::jsonb)) loop
      -- Une citation ne vaut que pour une preuve de cette course.
      if v_citation ? 'factVersionId' then
        insert into public.pluka_answer_sources (message_id, fact_version_id, citation_order)
        select v_answer, v.id, v_order
        from public.race_fact_versions v
        join public.race_facts f on f.id = v.fact_id
        where v.id = (v_citation ->> 'factVersionId')::uuid and f.race_id = v_race;
      elsif v_citation ? 'chunkId' then
        insert into public.pluka_answer_sources
          (message_id, source_id, source_snapshot_id, source_chunk_id, citation_order)
        select v_answer, s.id, ch.source_snapshot_id, ch.id, v_order
        from private.source_chunks ch
        join public.sources s on s.current_snapshot_id = ch.source_snapshot_id
        join public.races r on r.edition_id = s.edition_id
        where ch.id = (v_citation ->> 'chunkId')::uuid and r.id = v_race;
      end if;
      v_order := v_order + 1;
    end loop;
  end if;

  update public.pluka_messages set answer_status = p_status where id = p_message_id;
  update public.pluka_conversations set updated_at = now() where id = v_question.conversation_id;

  return jsonb_build_object('messageId', v_answer, 'created', true);
end;
$$;

comment on function public.worker_record_ask_answer(uuid, text, text, jsonb, text, text, integer, integer) is
  'Demander à PLUKA (0138) : la réponse du worker, ses citations vérifiées contre la course, le modèle et sa consommation. Idempotent. service_role.';

revoke all on function public.ask_pluka(uuid, uuid, text) from public, anon;
revoke all on function public.ask_pluka_conversation(uuid, uuid) from public, anon;
revoke all on function public.worker_ask_context(uuid) from public, anon, authenticated;
revoke all on function public.worker_record_ask_answer(uuid, text, text, jsonb, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.ask_pluka(uuid, uuid, text) to authenticated;
grant execute on function public.ask_pluka_conversation(uuid, uuid) to authenticated;
grant execute on function public.worker_ask_context(uuid) to service_role;
grant execute on function public.worker_record_ask_answer(uuid, text, text, jsonb, text, text, integer, integer)
  to service_role;

commit;
