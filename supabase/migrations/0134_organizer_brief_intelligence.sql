/*
 * 0134 — Race Intelligence dans le Brief organisateur (RI16).
 *
 * 00_PRODUCT_SPEC §27.1, §27.2 ; RACE_INTELLIGENCE §117 à §119, §185, RI35 ;
 * 03_PRIVACY_RLS §71, §77, §123 ; ACCEPTANCE AC-BRIEF-01 à 08 ; décisions du
 * 2026-12-05.
 *
 * - Chaque épreuve d'une organisation pilote porte, dans le snapshot du Brief,
 *   les conclusions de sa dernière analyse : couverture, peloton, principaux
 *   flux, barrières, nuits. Rien que ce que l'organisation lit déjà dans
 *   l'Analyse, avec les mêmes seuils : aucun groupe de moins de 10, aucune
 *   observation dont l'entité est masquée, aucun bucket, aucun participant.
 * - Le lien partagé n'exécute rien : il relit le snapshot (§118).
 * - Un run terminé régénère le Brief de son édition (§185, étape 10), au
 *   moment où sa transaction s'engage, avec tous ses agrégats écrits.
 */

begin;

-- ============================================================
-- 1. Les conclusions d'une épreuve, déjà masquées
-- ============================================================

create function private.organizer_brief_intelligence(p_race_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_run public.race_intelligence_runs%rowtype;
  v_waves jsonb;
  v_flows jsonb;
  v_cutoffs jsonb;
  v_weather jsonb;
begin
  if not private.race_intelligence_pilot_of_race(p_race_id) then
    return null;
  end if;

  select * into v_run
  from public.race_intelligence_runs
  where race_id = p_race_id and status = 'completed' and mode in ('beta', 'production')
  order by completed_at desc, id
  limit 1;

  if v_run.id is null then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'startWaveId', w.id, 'name', w.name, 'dispersionLabel', ws.dispersion_label)
      order by w.sort_order, w.id), '[]'::jsonb)
  into v_waves
  from public.race_intelligence_wave_summaries ws
  join public.race_start_waves w on w.id = ws.start_wave_id
  where ws.run_id = v_run.id and ws.participant_count >= 10;

  -- La vue synthétique de chaque point (00 §31.2), jamais ses tranches.
  select coalesce(jsonb_agg(jsonb_build_object(
      'raceWaypointId', wp.id, 'name', wp.name, 'summary', s -> 'summary')
      order by wp.sort_order, wp.id), '[]'::jsonb)
  into v_flows
  from jsonb_array_elements(coalesce(v_run.flow_summaries, '[]'::jsonb)) s
  join public.race_waypoints wp on wp.id = (s ->> 'raceWaypointId')::uuid
  where jsonb_typeof(s -> 'summary') = 'object'
    and (
      select max(f.modeled_count) from public.race_intelligence_waypoint_flows f
      where f.run_id = v_run.id and f.race_waypoint_id = wp.id
    ) >= 10;

  select coalesce(jsonb_agg(jsonb_build_object(
      'raceCutoffId', c.id,
      'waypointName', wp.name,
      'cutoffDatetime', c.cutoff_datetime,
      'sensitivity', cs.sensitivity)
      order by wp.sort_order, c.id), '[]'::jsonb)
  into v_cutoffs
  from public.race_intelligence_cutoff_summaries cs
  join public.race_cutoffs c on c.id = cs.race_cutoff_id
  join public.race_waypoints wp on wp.id = c.race_waypoint_id
  where cs.run_id = v_run.id and cs.participant_count >= 10;

  -- RI15 : la part attendue de nuit et les faits de la prévision, sans le
  -- détail par vague — l'Analyse le montre.
  select coalesce(jsonb_agg(jsonb_build_object(
      'raceWaypointId', wp.id,
      'name', wp.name,
      'conditionType', e.condition_type,
      'startDatetime', e.start_datetime,
      'endDatetime', e.end_datetime,
      'expectedExposedPct', e.expected_exposed_pct,
      'lowerExposedCount', e.lower_exposed_count,
      'upperExposedCount', e.upper_exposed_count,
      'modeledParticipantCount', e.modeled_participant_count,
      'summary', e.weather_summary,
      'providerUpdatedAt', e.provider_updated_at)
      order by wp.sort_order, e.start_datetime, e.id), '[]'::jsonb)
  into v_weather
  from public.race_intelligence_weather_exposures e
  join public.race_waypoints wp on wp.id = e.race_waypoint_id
  where e.run_id = v_run.id and e.modeled_participant_count >= 10;

  return jsonb_build_object(
    'completedAt', v_run.completed_at,
    'mode', v_run.mode,
    'coveragePct', v_run.coverage_pct,
    'coverageLabel', v_run.coverage_label,
    'participantCount', v_run.participant_count,
    'planCount', v_run.pluka_plan_count,
    'peloton', case
      when jsonb_typeof(v_run.peloton) = 'object'
        and coalesce((v_run.peloton ->> 'usableCount')::integer, 0) >= 10
      then jsonb_build_object(
        'basis', v_run.peloton -> 'basis',
        'usableCount', v_run.peloton -> 'usableCount',
        'dispersionLabel', v_run.peloton -> 'dispersionLabel')
    end,
    -- Une observation ne passe que si son entité est lisible ci-dessus : une
    -- vague, un point ou une barrière masqués ne se devinent pas par elle.
    'observations', coalesce((
      select jsonb_agg(o order by ord)
      from jsonb_array_elements(coalesce(v_run.observations, '[]'::jsonb)) with ordinality as t(o, ord)
      where case o ->> 'entityType'
        when 'race' then true
        when 'wave' then exists (
          select 1 from jsonb_array_elements(v_waves) x where x ->> 'startWaveId' = o ->> 'entityId')
        when 'waypoint' then exists (
          select 1 from jsonb_array_elements(v_flows) x where x ->> 'raceWaypointId' = o ->> 'entityId')
        when 'cutoff' then exists (
          select 1 from jsonb_array_elements(v_cutoffs) x where x ->> 'raceCutoffId' = o ->> 'entityId')
        when 'weather' then exists (
          select 1 from jsonb_array_elements(v_weather) x where x ->> 'raceWaypointId' = o ->> 'entityId')
        else false
      end), '[]'::jsonb),
    'waves', v_waves,
    'flows', v_flows,
    'cutoffs', v_cutoffs,
    'weather', v_weather
  );
end;
$$;

revoke all on function private.organizer_brief_intelligence(uuid) from public, anon, authenticated;

comment on function private.organizer_brief_intelligence(uuid) is
  'Les conclusions Race Intelligence d''une épreuve pour le Brief (RI16, 0134) : la dernière analyse, masquée comme l''Analyse. Nul hors pilote ou sans analyse.';

-- ============================================================
-- 2. Le contenu du Brief : 0131, plus les conclusions par épreuve
-- ============================================================

create or replace function private.organizer_brief_content(p_edition_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with races as (
    select r.id, r.name, r.start_datetime, r.timezone, r.cutoff_datetime
    from public.races r
    where r.edition_id = p_edition_id and r.status not in ('cancelled', 'archived')
  ),
  -- Une information compte quand sa version courante est publiée.
  published as (
    select f.race_id, f.category
    from public.race_facts f
    join public.race_fact_versions v on v.id = f.current_version_id
    where f.race_id in (select id from races)
      and f.archived_at is null
      and v.workflow_status = 'published'
  ),
  per_race as (
    select
      r.id,
      r.name,
      r.start_datetime,
      jsonb_build_object(
        'name', r.name,
        'startAt', r.start_datetime,
        'info', jsonb_build_object(
          'cutoffs',
            r.cutoff_datetime is not null
            or exists (select 1 from public.race_waypoints w where w.race_id = r.id and w.waypoint_type = 'cutoff')
            or exists (select 1 from published p where p.race_id = r.id and p.category = 'cutoff'),
          'aidStations',
            exists (
              select 1 from public.race_waypoints w
              where w.race_id = r.id and w.waypoint_type in ('aid_station', 'water')
            )
            or exists (select 1 from published p where p.race_id = r.id and p.category = 'aid'),
          'equipment',
            exists (select 1 from published p where p.race_id = r.id and p.category = 'equipment')
        ),
        'conflicts', (
          select count(*) from private.fact_candidates c
          where c.race_id = r.id and c.status = 'conflict'
        ),
        'toCheck', (
          select count(*) from private.fact_candidates c
          where c.race_id = r.id and c.status in ('detected', 'needs_review')
        ),
        'registered', (
          select count(*) from public.participant_races pr
          where pr.race_id = r.id and pr.status <> 'archived'
        ),
        'activated', (
          select count(*) from public.participant_races pr
          where pr.race_id = r.id and pr.status <> 'archived' and pr.user_id is not null
        ),
        'waves', (select count(*) from public.race_start_waves w where w.race_id = r.id),
        'activeNotices', (
          select count(*) from public.race_notices n
          where n.race_id = r.id
            and n.archived_at is null
            and (n.effective_until is null or n.effective_until > now())
        ),
        -- RI16 (0134) : nul hors pilote ou sans analyse.
        'intelligence', private.organizer_brief_intelligence(r.id)
      ) as body
    from races r
  ),
  -- Les changements officiels des 14 derniers jours : catégorie d'une
  -- information, titre d'un avis publié — de l'information officielle.
  changes as (
    select * from (
      select
        v.published_at as at,
        jsonb_build_object(
          'kind', 'fact', 'raceName', r.name, 'category', f.category, 'at', v.published_at
        ) as body
      from public.race_fact_versions v
      join public.race_facts f on f.id = v.fact_id
      join races r on r.id = f.race_id
      where v.workflow_status = 'published'
        and v.published_at > now() - interval '14 days'
        -- Une première publication n'est pas un changement.
        and v.version_number > 1
      union all
      select
        n.published_at,
        jsonb_build_object(
          'kind', 'notice', 'raceName', r.name, 'noticeType', n.notice_type,
          'severity', n.severity, 'title', n.title, 'at', n.published_at
        )
      from public.race_notices n
      join races r on r.id = n.race_id
      where n.archived_at is null and n.published_at > now() - interval '14 days'
    ) all_changes
    order by at desc
    limit 10
  ),
  community as (
    select
      count(*) as topics,
      count(*) filter (where t.created_at > now() - interval '7 days') as this_week
    from public.community_threads t
    where t.edition_id = p_edition_id and t.status = 'published'
  ),
  top_category as (
    select t.category
    from public.community_threads t
    where t.edition_id = p_edition_id and t.status = 'published'
    group by t.category
    order by count(*) desc, t.category
    limit 1
  )
  select jsonb_build_object(
    'version', 1,
    'eventName', ev.name,
    'editionYear', e.year,
    'timezone', coalesce((select r.timezone from races r order by r.start_datetime limit 1), 'Europe/Paris'),
    'firstStartAt', (select min(r.start_datetime) from races r),
    'lastStartAt', (select max(r.start_datetime) from races r),
    'races', coalesce((select jsonb_agg(p.body order by p.start_datetime, p.name) from per_race p), '[]'::jsonb),
    'changes', coalesce((select jsonb_agg(c.body order by c.at desc) from changes c), '[]'::jsonb),
    'community', (
      select jsonb_build_object(
        'topics', c.topics,
        'topicsThisWeek', c.this_week,
        'topCategory', (select tc.category from top_category tc)
      )
      from community c
    )
  )
  from public.editions e
  join public.events ev on ev.id = e.event_id
  where e.id = p_edition_id;
$$;

revoke all on function private.organizer_brief_content(uuid) from public, anon, authenticated;

comment on function private.organizer_brief_content(uuid) is
  'Le contenu du Brief organisateur (0131, 0134) : des comptes, des informations officielles et les conclusions Race Intelligence masquées ; jamais une ligne de participant.';

-- ============================================================
-- 3. Un run terminé régénère le Brief de son édition
-- ============================================================

/*
 * Déclenchée à l'engagement de la transaction du worker (contrainte
 * différée) : les vagues, flux, barrières et nuits du run sont alors écrits.
 * Un Brief qui ne se régénère pas ne doit pas faire perdre le run : il le
 * sera la nuit ou à l'ouverture.
 */
create function private.ri_refresh_organizer_brief()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_edition uuid;
begin
  select r.edition_id into v_edition from public.races r where r.id = new.race_id;
  if v_edition is not null then
    begin
      perform private.write_organizer_brief(v_edition);
    exception when others then
      raise warning 'Brief non régénéré après le run % : %', new.id, sqlerrm;
    end;
  end if;
  return null;
end;
$$;

revoke all on function private.ri_refresh_organizer_brief() from public, anon, authenticated;

create constraint trigger trg_ri_run_refresh_organizer_brief
  after insert on public.race_intelligence_runs
  deferrable initially deferred
  for each row
  when (new.status = 'completed' and new.mode in ('beta', 'production'))
  execute function private.ri_refresh_organizer_brief();

commit;
