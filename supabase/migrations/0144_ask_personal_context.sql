-- PLUKA — Demander à PLUKA, tranche 2 : le contexte personnel premium
-- Référence : 00_PRODUCT_SPEC §22.1 ; 04_ENTITLEMENTS §84 à §86 ; 03_PRIVACY_RLS
-- §63, §64, §124 ; ACCEPTANCE AC-ASK-04, AC-ASK-05 ; migration 0138 ; décisions
-- du 2026-12-08.
--
-- Pour un coureur Race Pass, PLUKA+ ou Organizer Included, PLUKA répond aussi
-- à partir de son Plan actif (heures de passage, arrêts, barrières et marges),
-- de ce qui est prévu à chaque point (nutrition, sacs, assistance) et, entre
-- J-14 et le départ, de ses Conditions. Un coureur Free garde les informations
-- de la course seules.
--
-- Les droits ne se décident pas ici : le worker les résout dans le domaine
-- (EntitlementService), comme pour les Conditions (0113). Cette fonction ne
-- fait que rendre au worker les données de la participation à qui appartient
-- la question — jamais celles d'un autre coureur.
--
-- Rien d'identifiant ne quitte la base pour le modèle : ni nom, ni téléphone,
-- ni courriel de l'assistant ou du contact d'urgence, ni consigne libre
-- d'assistance (elle peut en contenir).

begin;

-- ------------------------------------------------------------
-- 1. Les citations personnelles
-- ------------------------------------------------------------

alter table public.pluka_answer_sources
  -- Ce que la réponse a lu du coureur lui-même ; nul pour un fait ou un passage de source.
  add column personal_source text
    check (personal_source in ('plan', 'nutrition', 'bags', 'assistance', 'conditions')),
  add column race_plan_id uuid references public.race_plans(id) on delete set null,
  add column weather_run_id uuid references public.weather_forecast_runs(id) on delete set null,
  drop constraint pluka_answer_sources_check,
  add constraint pluka_answer_sources_check check (
    num_nonnulls(source_id, source_snapshot_id, fact_version_id, weather_forecast_point_id,
                 personal_source) >= 1
  );

create index pluka_answer_sources_race_plan_idx
  on public.pluka_answer_sources (race_plan_id) where race_plan_id is not null;
create index pluka_answer_sources_weather_run_idx
  on public.pluka_answer_sources (weather_run_id) where weather_run_id is not null;

comment on column public.pluka_answer_sources.personal_source is
  'Demander à PLUKA (0144) : la donnée du coureur citée — Plan, nutrition, sacs, assistance ou Conditions. Propriétaire seulement (03 §63, §124).';

-- ------------------------------------------------------------
-- 2. Le contexte personnel d'une question, pour le worker
-- ------------------------------------------------------------

create or replace function public.worker_ask_personal_context(p_message_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_message public.pluka_messages%rowtype;
  v_participation public.participant_races%rowtype;
  v_race public.races%rowtype;
  v_plan public.race_plans%rowtype;
  v_run public.weather_forecast_runs%rowtype;
begin
  select * into v_message from public.pluka_messages where id = p_message_id and role = 'user';
  if not found then
    return null;
  end if;

  -- La participation de la conversation, et seulement si elle appartient à son auteur.
  select p.* into v_participation
  from public.pluka_conversations c
  join public.participant_races p on p.id = c.participant_race_id and p.user_id = c.user_id
  where c.id = v_message.conversation_id;
  if v_participation.id is null then
    return null;
  end if;

  select * into v_race from public.races where id = v_participation.race_id;

  select * into v_plan from public.race_plans
  where participant_race_id = v_participation.id and status = 'active'
  order by version desc
  limit 1;

  if v_plan.id is not null then
    select * into v_run from public.weather_forecast_runs
    where race_plan_id = v_plan.id and scope = 'race_plan' and status = 'active'
    order by fetched_at desc
    limit 1;
  end if;

  return jsonb_build_object(
    'userId', v_participation.user_id,
    'participantRaceId', v_participation.id,
    'race', jsonb_build_object(
      'startDatetime', coalesce(v_participation.personal_start_datetime, v_race.start_datetime),
      'timezone', v_race.timezone),
    'plan', case when v_plan.id is null then null else jsonb_build_object(
      'racePlanId', v_plan.id,
      'version', v_plan.version,
      'generatedAt', v_plan.generated_at,
      'targetDurationSeconds', v_plan.target_duration_seconds,
      'plannedFinishAt', v_plan.planned_finish_datetime,
      'waypoints', coalesce((
        select jsonb_agg(jsonb_build_object(
          'name', rw.name,
          'type', rw.waypoint_type,
          'distanceKm', rw.distance_km,
          'elevationGainM', rw.elevation_gain_cumulative_m,
          'plannedArrivalAt', pw.planned_arrival_at,
          'elapsedSeconds', pw.planned_elapsed_seconds,
          'stopSeconds', pw.stop_duration_seconds,
          'cutoffAt', cut.cutoff_datetime,
          'cutoffBasis', cut.basis,
          'marginSeconds', cut.margin_seconds,
          'marginStatus', cut.status)
          order by pw.sort_order, rw.distance_km)
        from public.plan_waypoints pw
        join public.race_waypoints rw on rw.id = pw.race_waypoint_id
        left join lateral (
          select rc.cutoff_datetime, rc.basis, cs.margin_seconds, cs.status
          from public.plan_cutoff_statuses cs
          join public.race_cutoffs rc on rc.id = cs.race_cutoff_id
          where cs.plan_waypoint_id = pw.id and cs.race_plan_id = v_plan.id
          order by rc.cutoff_datetime
          limit 1
        ) cut on true
        where pw.race_plan_id = v_plan.id), '[]'::jsonb)
    ) end,
    -- Ce qui est prévu à chaque point : produits et quantités, jamais une cible recalculée.
    'nutrition', case when v_plan.id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'label', nw.label,
        'plannedAt', nw.planned_at,
        'distanceKm', nw.distance_km,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'label', coalesce(ni.product_label_snapshot, ni.generic_label),
            'action', ni.action,
            'quantity', ni.quantity,
            'unit', ni.unit)
            order by ni.created_at, ni.id)
          from public.nutrition_waypoint_items ni
          where ni.nutrition_waypoint_id = nw.id), '[]'::jsonb))
        order by nw.sort_order, nw.elapsed_seconds)
      from public.nutrition_plans np
      join public.nutrition_waypoints nw on nw.nutrition_plan_id = np.id
      where np.race_plan_id = v_plan.id and np.enabled), '[]'::jsonb) end,
    'bags', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', b.name,
        'type', b.bag_type,
        'waypoint', rw.name,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object('label', bi.label, 'quantity', bi.quantity, 'unit', bi.unit)
            order by bi.created_at, bi.id)
          from public.bag_items bi where bi.bag_id = b.id), '[]'::jsonb))
        order by b.created_at, b.id)
      from public.bags b
      left join public.race_waypoints rw on rw.id = b.race_waypoint_id
      where b.participant_race_id = v_participation.id), '[]'::jsonb),
    -- Les points d'assistance et leur heure ; ni l'assistant, ni ses consignes libres.
    'assistance', coalesce((
      select jsonb_agg(jsonb_build_object(
        'waypoint', rw.name,
        'plannedAt', aa.planned_at,
        'windowBeforeMinutes', aa.window_before_minutes,
        'windowAfterMinutes', aa.window_after_minutes,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object('label', ai.label, 'quantity', ai.quantity, 'unit', ai.unit)
            order by ai.created_at, ai.id)
          from public.assistance_items ai where ai.assistance_assignment_id = aa.id), '[]'::jsonb))
        order by aa.planned_at, aa.sort_order)
      from public.assistance_assignments aa
      join public.race_assistants ra on ra.id = aa.assistant_id
      join public.race_waypoints rw on rw.id = aa.race_waypoint_id
      where ra.participant_race_id = v_participation.id), '[]'::jsonb),
    'conditions', case when v_run.id is null then null else jsonb_build_object(
      'weatherRunId', v_run.id,
      'fetchedAt', v_run.fetched_at,
      'forecastIssuedAt', v_run.forecast_issued_at,
      'points', coalesce((
        select jsonb_agg(jsonb_build_object(
          'name', rw.name,
          'distanceKm', wp.distance_km,
          'altitudeM', wp.route_altitude_m,
          'plannedAt', wp.planned_datetime,
          'temperatureC', wp.temperature_c,
          'apparentTemperatureC', wp.apparent_temperature_c,
          'precipitationProbabilityPct', wp.precipitation_probability_pct,
          'precipitationMm', wp.precipitation_amount_mm,
          'windKmh', wp.wind_speed_kmh,
          'gustKmh', wp.wind_gust_kmh)
          order by wp.planned_datetime, wp.point_key)
        from public.weather_forecast_points wp
        left join public.race_waypoints rw on rw.id = wp.race_waypoint_id
        where wp.weather_run_id = v_run.id and wp.race_waypoint_id is not null), '[]'::jsonb)
    ) end
  );
end;
$$;

comment on function public.worker_ask_personal_context(uuid) is
  'Demander à PLUKA (0144) : le Plan actif, la nutrition, les sacs, l''assistance (sans identité) et la dernière prévision active de la participation qui pose la question. Les droits sont décidés par le worker dans le domaine. service_role.';

revoke all on function public.worker_ask_personal_context(uuid) from public, anon, authenticated;
grant execute on function public.worker_ask_personal_context(uuid) to service_role;

-- ------------------------------------------------------------
-- 3. La réponse : citations personnelles revérifiées contre la participation
-- ------------------------------------------------------------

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
  v_participation uuid;
  v_answer uuid;
  v_citation jsonb;
  v_order smallint := 0;
  v_theme text;
  v_course_cited boolean := false;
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

  select p.race_id, p.id into v_race, v_participation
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
      -- Une citation ne vaut que pour une preuve de cette course…
      if v_citation ? 'factVersionId' then
        insert into public.pluka_answer_sources (message_id, fact_version_id, citation_order)
        select v_answer, v.id, v_order
        from public.race_fact_versions v
        join public.race_facts f on f.id = v.fact_id
        where v.id = (v_citation ->> 'factVersionId')::uuid and f.race_id = v_race;
        v_course_cited := v_course_cited or found;
      elsif v_citation ? 'chunkId' then
        insert into public.pluka_answer_sources
          (message_id, source_id, source_snapshot_id, source_chunk_id, citation_order)
        select v_answer, s.id, ch.source_snapshot_id, ch.id, v_order
        from private.source_chunks ch
        join public.sources s on s.current_snapshot_id = ch.source_snapshot_id
        join public.races r on r.edition_id = s.edition_id
        where ch.id = (v_citation ->> 'chunkId')::uuid and r.id = v_race;
        v_course_cited := v_course_cited or found;
      -- … ou pour une donnée de la participation qui a posé la question (0144).
      elsif v_citation ? 'personal' and v_citation ->> 'personal' = 'conditions' then
        insert into public.pluka_answer_sources
          (message_id, personal_source, race_plan_id, weather_run_id, citation_order)
        select v_answer, 'conditions', rp.id, wr.id, v_order
        from public.race_plans rp
        left join public.weather_forecast_runs wr
          on wr.id = (v_citation ->> 'weatherRunId')::uuid and wr.race_plan_id = rp.id
        where rp.id = (v_citation ->> 'racePlanId')::uuid and rp.participant_race_id = v_participation
          and ((v_citation ->> 'weatherRunId') is null or wr.id is not null);
      elsif v_citation ? 'personal'
            and v_citation ->> 'personal' in ('plan', 'nutrition', 'bags', 'assistance') then
        insert into public.pluka_answer_sources
          (message_id, personal_source, race_plan_id, citation_order)
        select v_answer, v_citation ->> 'personal', rp.id, v_order
        from public.race_plans rp
        where rp.id = (v_citation ->> 'racePlanId')::uuid and rp.participant_race_id = v_participation;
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
  -- Une réponse tirée des seules données du coureur ne dit rien d'un manque
  -- d'information officielle : elle ne nourrit pas les questions agrégées (0144).
  if p_status = 'answered' and not v_course_cited then
    v_theme := null;
  end if;

  update public.pluka_messages set answer_status = p_status, theme = v_theme where id = p_message_id;
  update public.pluka_conversations set updated_at = now() where id = v_question.conversation_id;

  return jsonb_build_object('messageId', v_answer, 'created', true);
end;
$$;

comment on function public.worker_record_ask_answer(uuid, text, text, jsonb, text, text, integer, integer, text) is
  'Demander à PLUKA (0138, thème 0139, citations personnelles 0144) : la réponse du worker, ses citations vérifiées contre la course ou la participation, le modèle, sa consommation et le thème. Une réponse sans citation de la course n''a pas de thème. Idempotent. service_role.';

-- ------------------------------------------------------------
-- 4. La conversation rend les citations personnelles à son propriétaire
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
            'trustLevel', v.trust_level,
            'personalSource', a.personal_source,
            'planVersion', rp.version,
            'planGeneratedAt', rp.generated_at,
            'forecastFetchedAt', wr.fetched_at)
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
          left join public.race_plans rp on rp.id = a.race_plan_id
          left join public.weather_forecast_runs wr on wr.id = a.weather_run_id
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
  'Demander à PLUKA (0138, citations personnelles 0144) : une conversation du propriétaire (la plus récente par défaut), ses messages et leurs citations, et la liste de ses conversations pour cette course.';

commit;
