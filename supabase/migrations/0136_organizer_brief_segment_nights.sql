/*
 * 0136 — Les nuits par tronçon dans le Brief organisateur.
 *
 * RACE_INTELLIGENCE §87, §88, §195.3, §195.4 ; 00_PRODUCT_SPEC §27.4 ;
 * 03_PRIVACY_RLS §77 ; décisions du 2026-12-05.
 *
 * `private.organizer_brief_intelligence` (0134) rend en plus
 * `weatherSegments` : les expositions de tronçon de la dernière analyse
 * (0135), sous les mêmes règles que l'Analyse (population modélisée d'au
 * moins 10, aucun participant), sans détail par vague comme les nuits aux
 * points. Le reste de la fonction est inchangé. Les Briefs existants
 * prennent la nouvelle forme à leur prochaine régénération (nuit, ouverture
 * ou fin de run) ; le lien partagé relit toujours le snapshot.
 */

begin;

create or replace function private.organizer_brief_intelligence(p_race_id uuid)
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
  v_segments jsonb;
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

  -- §87, §88 (0136) : la nuit sur un tronçon, nommé par ses deux points,
  -- sans le détail par vague comme aux points.
  select coalesce(jsonb_agg(jsonb_build_object(
      'raceSegmentId', s.id,
      'fromName', a.name,
      'toName', b.name,
      'conditionType', e.condition_type,
      'startDatetime', e.start_datetime,
      'endDatetime', e.end_datetime,
      'expectedExposedPct', e.expected_exposed_pct,
      'lowerExposedCount', e.lower_exposed_count,
      'upperExposedCount', e.upper_exposed_count,
      'modeledParticipantCount', e.modeled_participant_count,
      'summary', e.weather_summary,
      'providerUpdatedAt', e.provider_updated_at)
      order by s.sort_order, e.start_datetime, e.id), '[]'::jsonb)
  into v_segments
  from public.race_intelligence_weather_exposures e
  join public.race_segments s on s.id = e.race_segment_id
  join public.race_waypoints a on a.id = s.from_waypoint_id
  join public.race_waypoints b on b.id = s.to_waypoint_id
  where e.run_id = v_run.id and e.race_waypoint_id is null
    and e.modeled_participant_count >= 10;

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
    'weather', v_weather,
    'weatherSegments', v_segments
  );
end;
$$;

comment on function private.organizer_brief_intelligence(uuid) is
  'Les conclusions Race Intelligence d''une épreuve pour le Brief (RI16, 0134 ; tronçons, 0136) : la dernière analyse, masquée comme l''Analyse. Nul hors pilote ou sans analyse.';

commit;
