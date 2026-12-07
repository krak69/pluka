-- PLUKA — Questions participants agrégées, tranche 1
-- Référence : 00_PRODUCT_SPEC §34 ; 01_ARCHITECTURE §21.1, §22 ; 02_DATA_MODEL §24.1 ;
-- 03_PRIVACY_RLS §65 ; RACE_INTELLIGENCE §115 ; ACCEPTANCE AC-B2B-Q-01 à 04 ;
-- prototype, « Ce que vos participants cherchent » (onglet Participants).
--
-- Chaque question de Demander à PLUKA reçoit un thème : la catégorie du fait
-- publié que sa réponse cite, sinon celle que le modèle a choisie dans la liste
-- fermée des catégories. L'organisation lit des agrégats sur 7 jours glissants,
-- par course, chacun d'au moins 10 participants :
--   - `theme`      : participants ayant posé une question sur ce thème ;
--   - `documented` : participants dont la réponse s'appuyait sur ce fait publié
--                    (« information beaucoup demandée », AC-B2B-Q-04) ;
--   - `missing`    : participants restés sans fait publié pour répondre, sur ce
--                    thème (« information manquante potentielle », AC-B2B-Q-03).
-- Aucun texte de question n'en sort : `normalized_question` reste vide, et le
-- libellé d'un fait vient du fait lui-même, déjà public.

begin;

-- ------------------------------------------------------------
-- 1. Le thème d'une question, au moment où le worker y répond
-- ------------------------------------------------------------

drop function public.worker_record_ask_answer(uuid, text, text, jsonb, text, text, integer, integer);

create or replace function public.worker_record_ask_answer(
  p_message_id uuid,
  p_status text,
  p_content text,
  p_citations jsonb,
  p_ai_model text,
  p_prompt_version text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_theme text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_question public.pluka_messages%rowtype;
  v_race uuid;
  v_answer uuid;
  v_citation jsonb;
  v_order smallint := 0;
  v_theme text;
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

  -- Le fait cité tranche le thème ; à défaut, celui du modèle, s'il est connu.
  select f.category::text into v_theme
  from public.pluka_answer_sources a
  join public.race_fact_versions v on v.id = a.fact_version_id
  join public.race_facts f on f.id = v.fact_id
  where a.message_id = v_answer
  order by a.citation_order, a.id
  limit 1;
  if v_theme is null and p_theme = any (enum_range(null::public.fact_category)::text[]) then
    v_theme := p_theme;
  end if;

  update public.pluka_messages set answer_status = p_status, theme = v_theme where id = p_message_id;
  update public.pluka_conversations set updated_at = now() where id = v_question.conversation_id;

  return jsonb_build_object('messageId', v_answer, 'created', true);
end;
$$;

comment on function public.worker_record_ask_answer(uuid, text, text, jsonb, text, text, integer, integer, text) is
  'Demander à PLUKA (0138, thème 0139) : la réponse du worker, ses citations vérifiées contre la course, le modèle, sa consommation et le thème de la question (catégorie du fait cité, sinon celle du modèle). Idempotent. service_role.';

revoke all on function public.worker_record_ask_answer(uuid, text, text, jsonb, text, text, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.worker_record_ask_answer(uuid, text, text, jsonb, text, text, integer, integer, text)
  to service_role;

-- ------------------------------------------------------------
-- 2. Les snapshots
-- ------------------------------------------------------------

alter table public.question_insight_snapshots
  add column kind text not null default 'theme'
    check (kind in ('theme', 'documented', 'missing')),
  add constraint question_insight_snapshots_theme_known
    check (theme = any (enum_range(null::public.fact_category)::text[]));

create or replace function private.refresh_question_insights(p_race_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_end timestamptz := now();
  v_start timestamptz := now() - interval '7 days';
  v_rows integer;
begin
  -- Deux lectures simultanées ne recalculent pas l'une par-dessus l'autre.
  perform pg_advisory_xact_lock(hashtext('question-insights:' || p_race_id::text));

  delete from public.question_insight_snapshots where race_id = p_race_id;

  with questions as (
    select
      p.id as participant_race_id,
      coalesce(m.theme, 'other') as theme,
      (select array_agg(distinct v.fact_id)
       from public.pluka_messages a
       join public.pluka_answer_sources s on s.message_id = a.id
       join public.race_fact_versions v on v.id = s.fact_version_id
       where a.reply_to_message_id = m.id) as facts
    from public.pluka_messages m
    join public.pluka_conversations c on c.id = m.conversation_id
    join public.participant_races p on p.id = c.participant_race_id
    where p.race_id = p_race_id
      and m.role = 'user'
      -- Une question sans réponse (en attente, indisponible) ne dit rien de l'information.
      and m.answer_status in ('answered', 'not_found')
      and m.created_at >= v_start and m.created_at < v_end
  ),
  grouped as (
    select 'theme' as kind, q.theme, null::uuid as fact_id, count(distinct q.participant_race_id) as n
    from questions q
    group by q.theme
    union all
    select 'documented', f.category::text, f.id, count(distinct q.participant_race_id)
    from questions q
    cross join lateral unnest(q.facts) as cited(fact_id)
    join public.race_facts f on f.id = cited.fact_id
    group by f.category, f.id
    union all
    select 'missing', q.theme, null, count(distinct q.participant_race_id)
    from questions q
    where q.facts is null
    group by q.theme
  )
  insert into public.question_insight_snapshots (
    race_id, window_start, window_end, theme, normalized_question, participant_count,
    official_answer_available, official_answer_fact_id, kind, generated_at
  )
  select
    p_race_id, v_start, v_end, r.theme, null, r.n,
    r.kind = 'documented' and exists (
      select 1 from public.race_facts f
      join public.race_fact_versions v on v.id = f.current_version_id
      where f.id = r.fact_id and v.workflow_status = 'published' and v.trust_level = 'official'
    ),
    r.fact_id, r.kind, v_end
  from grouped r
  -- §20 d'AGENTS : rien sous 10 participants, pas même dans une ligne de détail.
  where r.n >= 10;

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

revoke all on function private.refresh_question_insights(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------
-- 3. Lecture organisateur
-- ------------------------------------------------------------

create or replace function public.organizer_question_insights(p_race_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_generated timestamptz;
begin
  if not (private.user_can_manage_race(p_race_id, 'viewer') or private.is_pluka_staff()) then
    raise exception 'course inaccessible' using errcode = '42501';
  end if;

  -- Recalculé à l'ouverture quand le dernier calcul a plus de 15 minutes.
  select max(generated_at) into v_generated
  from public.question_insight_snapshots where race_id = p_race_id;
  if v_generated is null or v_generated < now() - interval '15 minutes' then
    perform private.refresh_question_insights(p_race_id);
    v_generated := now();
  end if;

  return jsonb_build_object(
    'windowDays', 7,
    'generatedAt', v_generated,
    'minimumGroup', 10,
    'themes', coalesce((
      select jsonb_agg(jsonb_build_object('theme', s.theme, 'participantCount', s.participant_count)
        order by s.participant_count desc, s.theme)
      from public.question_insight_snapshots s
      where s.race_id = p_race_id and s.kind = 'theme'), '[]'::jsonb),
    'documented', coalesce((
      select jsonb_agg(jsonb_build_object(
        'factId', s.official_answer_fact_id,
        'theme', s.theme,
        'participantCount', s.participant_count,
        'official', s.official_answer_available,
        'value', coalesce(v.value_text,
          case when v.value_number is null then null
               else trim(v.value_number::text || ' ' || coalesce(v.unit, '')) end))
        order by s.participant_count desc, s.theme)
      from public.question_insight_snapshots s
      left join public.race_facts f on f.id = s.official_answer_fact_id
      left join public.race_fact_versions v on v.id = f.current_version_id
        and v.workflow_status = 'published'
      where s.race_id = p_race_id and s.kind = 'documented'), '[]'::jsonb),
    'missing', coalesce((
      select jsonb_agg(jsonb_build_object('theme', s.theme, 'participantCount', s.participant_count)
        order by s.participant_count desc, s.theme)
      from public.question_insight_snapshots s
      where s.race_id = p_race_id and s.kind = 'missing'), '[]'::jsonb)
  );
end;
$$;

comment on function public.organizer_question_insights(uuid) is
  'Questions participants agrégées (0139) : thèmes, informations beaucoup demandées, informations manquantes, sur 7 jours, chaque ligne d''au moins 10 participants. Membres de l''organisation de la course et équipe PLUKA ; recalculé à l''ouverture au-delà de 15 minutes.';

revoke all on function public.organizer_question_insights(uuid) from public, anon;
grant execute on function public.organizer_question_insights(uuid) to authenticated;

commit;
