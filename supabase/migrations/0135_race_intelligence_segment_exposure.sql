-- PLUKA — Race Intelligence : exposition à la nuit par tronçon (§87, §88)
-- Référence : RACE_INTELLIGENCE §87, §88, §137, §195.4 ; 03_PRIVACY_RLS §70,
-- §71 ; décisions du 2026-12-05 (config beta.3, flag
-- `weather_b2b_segment_exposure`).
--
-- Un tronçon officiel (`race_segments`, entre deux points consécutifs)
-- s'expose quand le passage est estimé à ses deux bouts : la part du peloton
-- attendue sur le sentier entre ces points pendant la nuit.
--
-- 1. une exposition porte un point OU un tronçon, et part avec lui : le
--    `on delete set null` de 0001 rendait impossible la suppression d'un
--    point ou d'un tronçon exposé (la contrainte « au moins un » échouait) ;
-- 2. le snapshot du worker porte les tronçons ;
-- 3. le run enregistre leurs expositions ;
-- 4. la lecture organisateur les rend, nommées par leurs deux points, avec
--    les vagues d'au moins 10.

begin;

-- ============================================================
-- 1. Un point ou un tronçon, et la cascade comme les flux
-- ============================================================

alter table public.race_intelligence_weather_exposures
  drop constraint race_intelligence_weather_exposures_race_waypoint_id_fkey,
  drop constraint race_intelligence_weather_exposures_race_segment_id_fkey,
  drop constraint race_intelligence_weather_exposures_check1,
  add constraint race_intelligence_weather_exposures_race_waypoint_id_fkey
    foreign key (race_waypoint_id) references public.race_waypoints(id) on delete cascade,
  add constraint race_intelligence_weather_exposures_race_segment_id_fkey
    foreign key (race_segment_id) references public.race_segments(id) on delete cascade,
  add constraint race_intelligence_weather_exposures_zone_check
    check (num_nonnulls(race_waypoint_id, race_segment_id) = 1);

create index if not exists ix_ri_weather_exposures_segment
  on public.race_intelligence_weather_exposures (race_segment_id)
  where race_segment_id is not null;

-- ============================================================
-- 2. Les tronçons, dans le snapshot du worker
-- ============================================================

create or replace function public.worker_race_intelligence_input(p_race_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'raceId', r.id,
    'timezone', r.timezone,
    'startDatetime', r.start_datetime,
    'status', r.status,
    'pilot', private.race_intelligence_pilot_of_race(r.id),
    'waves', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'sortOrder', w.sort_order, 'startDatetime', w.start_datetime) order by w.id)
      from public.race_start_waves w where w.race_id = r.id), '[]'::jsonb),
    'waypoints', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', wp.id, 'sortOrder', wp.sort_order, 'label', wp.name,
        'distanceKm', wp.distance_km, 'type', wp.waypoint_type,
        'latitude', wp.latitude, 'longitude', wp.longitude, 'altitudeM', wp.altitude_m)
        order by wp.id)
      from public.race_waypoints wp where wp.race_id = r.id), '[]'::jsonb),
    -- §87 (0135) : les tronçons officiels, entre deux points consécutifs.
    'segments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'fromWaypointId', s.from_waypoint_id,
        'toWaypointId', s.to_waypoint_id, 'sortOrder', s.sort_order) order by s.id)
      from public.race_segments s where s.race_id = r.id), '[]'::jsonb),
    'cutoffs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'raceWaypointId', c.race_waypoint_id,
        'cutoffDatetime', c.cutoff_datetime, 'basis', c.basis) order by c.id)
      from public.race_cutoffs c where c.race_id = r.id), '[]'::jsonb),
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'participantRaceId', pr.id,
        'status', pr.status,
        'joined', pr.user_id is not null,
        'startWaveId', pr.start_wave_id,
        'personalStartDatetime', pr.personal_start_datetime) order by pr.id)
      from public.participant_races pr where pr.race_id = r.id), '[]'::jsonb),
    'planAnchors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'participantRaceId', rp.participant_race_id,
        'racePlanId', rp.id,
        'planVersion', rp.version,
        'waypoints', coalesce((
          select jsonb_agg(jsonb_build_object(
            'raceWaypointId', pw.race_waypoint_id,
            'arrivalElapsedSeconds', pw.planned_elapsed_seconds,
            'departureElapsedSeconds', pw.planned_elapsed_seconds + coalesce(pw.stop_duration_seconds, 0))
            order by pw.race_waypoint_id)
          from public.plan_waypoints pw
          where pw.race_plan_id = rp.id and pw.race_waypoint_id is not null), '[]'::jsonb)
      ) order by rp.id)
      from public.race_plans rp
      join public.participant_races pr on pr.id = rp.participant_race_id
      where pr.race_id = r.id and rp.status = 'active'), '[]'::jsonb),
    'performanceSignals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'signalId', s.id,
        'participantRaceId', s.participant_race_id,
        'provider', s.provider,
        'value', s.value,
        'category', s.category) order by s.id)
      from private.participant_performance_signals s
      join public.participant_races pr on pr.id = s.participant_race_id
      where pr.race_id = r.id), '[]'::jsonb)
  )
  from public.races r
  where r.id = p_race_id;
$$;

-- ============================================================
-- 3. Le run et ses expositions de tronçon
-- ============================================================

create or replace function public.worker_record_race_intelligence_run(
  p_race_id uuid,
  p_run jsonb,
  p_members jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_existing uuid;
  v_run uuid;
  v_meta jsonb := p_run -> 'metadata';
  v_coverage jsonb := p_run -> 'coverage';
  v_flow jsonb;
  v_bucket jsonb;
begin
  select id into v_existing
  from public.race_intelligence_runs
  where race_id = p_race_id
    and status = 'completed'
    and mode = (v_meta ->> 'mode')::public.race_intelligence_mode
    and input_hash = v_meta ->> 'inputHash'
    and algorithm_version = v_meta ->> 'algorithmVersion'
    and config_version = v_meta ->> 'configVersion'
    and coalesce(calibration_version, '') = coalesce(v_meta ->> 'calibrationVersion', '');
  if v_existing is not null then
    return jsonb_build_object('runId', v_existing, 'created', false);
  end if;

  insert into public.race_intelligence_runs (
    race_id, mode, status, algorithm_version, config_version, calibration_version, input_hash,
    coverage_pct, coverage_label, participant_count, usable_signal_count, pluka_plan_count,
    generic_estimate_count, input_snapshot, readiness, primary_performance_provider,
    peloton, observations, issues, flow_summaries, started_at, completed_at
  ) values (
    p_race_id,
    (v_meta ->> 'mode')::public.race_intelligence_mode,
    'completed',
    v_meta ->> 'algorithmVersion',
    v_meta ->> 'configVersion',
    v_meta ->> 'calibrationVersion',
    v_meta ->> 'inputHash',
    (v_coverage ->> 'coveragePct')::numeric,
    (v_coverage ->> 'coverageLabel')::public.coverage_label,
    (v_coverage ->> 'participantCount')::integer,
    (v_coverage ->> 'usableSignalCount')::integer,
    (v_coverage ->> 'planCount')::integer,
    (v_coverage ->> 'genericCount')::integer,
    coalesce(p_run -> 'inputSnapshot', '{}'::jsonb),
    coalesce(p_run -> 'readiness', '{}'::jsonb) || jsonb_build_object('status', p_run ->> 'status'),
    (v_coverage ->> 'primaryProvider')::public.enrichment_provider,
    p_run -> 'peloton',
    coalesce(p_run -> 'observations', '[]'::jsonb),
    coalesce(p_run -> 'issues', '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'raceWaypointId', f ->> 'raceWaypointId', 'summary', f -> 'summary'))
      from jsonb_array_elements(coalesce(p_run -> 'waypointFlows', '[]'::jsonb)) f
      where f ? 'summary'), '[]'::jsonb),
    (p_run ->> 'startedAt')::timestamptz,
    now()
  )
  returning id into v_run;

  insert into public.race_intelligence_wave_summaries (
    run_id, start_wave_id, participant_count, coverage_pct, dispersion_label, metrics
  )
  select v_run, (w ->> 'startWaveId')::uuid, (w ->> 'participantCount')::integer,
    (w ->> 'coveragePct')::numeric, (w ->> 'dispersionLabel')::public.dispersion_label,
    jsonb_build_object('basis', w -> 'basis', 'usableCount', w -> 'usableCount')
  from jsonb_array_elements(coalesce(p_run -> 'waveSummaries', '[]'::jsonb)) w;

  for v_flow in select * from jsonb_array_elements(coalesce(p_run -> 'waypointFlows', '[]'::jsonb)) loop
    for v_bucket in select * from jsonb_array_elements(v_flow -> 'buckets') loop
      insert into public.race_intelligence_waypoint_flows (
        run_id, race_waypoint_id, time_bucket_start, bucket_minutes, expected_count,
        lower_estimate, upper_estimate, wave_breakdown, modeled_count, coverage_pct
      ) values (
        v_run,
        (v_flow ->> 'raceWaypointId')::uuid,
        (v_bucket ->> 'start')::timestamptz,
        (v_flow ->> 'bucketMinutes')::smallint,
        (v_bucket ->> 'expectedCount')::integer,
        (v_bucket ->> 'lowerEstimate')::integer,
        (v_bucket ->> 'upperEstimate')::integer,
        coalesce(v_bucket -> 'waveBreakdown', '{}'::jsonb),
        (v_flow ->> 'modeledCount')::integer,
        (v_flow ->> 'coveragePct')::numeric
      );
    end loop;
  end loop;

  insert into public.race_intelligence_cutoff_summaries (
    run_id, race_cutoff_id, sensitivity, participant_count, margin_buckets, wave_breakdown
  )
  select v_run, (c ->> 'raceCutoffId')::uuid, (c ->> 'sensitivity')::public.sensitivity_label,
    (c ->> 'participantCount')::integer, c -> 'marginBuckets', coalesce(c -> 'waveBreakdown', '{}'::jsonb)
  from jsonb_array_elements(coalesce(p_run -> 'cutoffSummaries', '[]'::jsonb)) c;

  -- RI15 : l'exposition agrégée, ses bornes, son dénominateur et sa prévision.
  insert into public.race_intelligence_weather_exposures (
    run_id, race_waypoint_id, condition_type, start_datetime, end_datetime,
    expected_exposed_pct, expected_exposed_count, lower_exposed_count, upper_exposed_count,
    modeled_participant_count, coverage_pct, wave_breakdown, weather_summary,
    provider, provider_updated_at
  )
  select v_run, (e ->> 'raceWaypointId')::uuid,
    (e ->> 'conditionType')::public.detected_condition_type,
    (e ->> 'startDatetime')::timestamptz, (e ->> 'endDatetime')::timestamptz,
    (e ->> 'expectedExposedPct')::numeric, (e ->> 'expectedExposedCount')::numeric,
    (e ->> 'lowerExposedCount')::integer, (e ->> 'upperExposedCount')::integer,
    (e ->> 'modeledParticipantCount')::integer, (e ->> 'coveragePct')::numeric,
    coalesce(e -> 'waveBreakdown', '{}'::jsonb), coalesce(e -> 'summary', '{}'::jsonb),
    e ->> 'provider', (e ->> 'providerUpdatedAt')::timestamptz
  from jsonb_array_elements(coalesce(p_run -> 'weatherExposures', '[]'::jsonb)) e;

  -- §87 (0135) : l'exposition d'un tronçon, sans point.
  insert into public.race_intelligence_weather_exposures (
    run_id, race_segment_id, condition_type, start_datetime, end_datetime,
    expected_exposed_pct, expected_exposed_count, lower_exposed_count, upper_exposed_count,
    modeled_participant_count, coverage_pct, wave_breakdown, weather_summary,
    provider, provider_updated_at
  )
  select v_run, (e ->> 'raceSegmentId')::uuid,
    (e ->> 'conditionType')::public.detected_condition_type,
    (e ->> 'startDatetime')::timestamptz, (e ->> 'endDatetime')::timestamptz,
    (e ->> 'expectedExposedPct')::numeric, (e ->> 'expectedExposedCount')::numeric,
    (e ->> 'lowerExposedCount')::integer, (e ->> 'upperExposedCount')::integer,
    (e ->> 'modeledParticipantCount')::integer, (e ->> 'coveragePct')::numeric,
    coalesce(e -> 'waveBreakdown', '{}'::jsonb), coalesce(e -> 'summary', '{}'::jsonb),
    e ->> 'provider', (e ->> 'providerUpdatedAt')::timestamptz
  from jsonb_array_elements(coalesce(p_run -> 'weatherSegmentExposures', '[]'::jsonb)) e;

  insert into private.race_intelligence_run_members (
    run_id, participant_race_id, signal_type, race_plan_id, performance_signal_id
  )
  select v_run, (m ->> 'participantRaceId')::uuid, m ->> 'signalType',
    (m ->> 'racePlanId')::uuid, (m ->> 'performanceSignalId')::uuid
  from jsonb_array_elements(coalesce(p_members, '[]'::jsonb)) m;

  return jsonb_build_object('runId', v_run, 'created', true);
exception
  when unique_violation then
    -- Un retry concurrent a écrit le même run : on rend le sien.
    select id into v_existing
    from public.race_intelligence_runs
    where race_id = p_race_id and status = 'completed'
      and input_hash = v_meta ->> 'inputHash'
      and config_version = v_meta ->> 'configVersion';
    return jsonb_build_object('runId', v_existing, 'created', false);
end;
$$;

-- ============================================================
-- 4. Lecture organisateur : les tronçons, déjà agrégés
-- ============================================================

create or replace function public.organizer_race_intelligence(p_race_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_run public.race_intelligence_runs%rowtype;
  v_failed_at timestamptz;
begin
  if not (private.user_can_manage_race(p_race_id, 'viewer') or private.is_pluka_staff()) then
    raise exception 'course inaccessible' using errcode = '42501';
  end if;

  if not private.race_intelligence_pilot_of_race(p_race_id) then
    return jsonb_build_object('state', 'not_pilot');
  end if;

  select * into v_run
  from public.race_intelligence_runs
  where race_id = p_race_id and status = 'completed' and mode in ('beta', 'production')
  order by completed_at desc, id
  limit 1;

  select max(created_at) into v_failed_at
  from public.race_intelligence_runs
  where race_id = p_race_id and status = 'failed'
    and (v_run.id is null or created_at > v_run.completed_at);

  if v_run.id is null then
    return jsonb_build_object('state', 'pending', 'failedAt', v_failed_at);
  end if;

  return jsonb_build_object(
    'state', 'ready',
    'failedAt', v_failed_at,
    'run', jsonb_build_object(
      'completedAt', v_run.completed_at,
      'mode', v_run.mode,
      'algorithmVersion', v_run.algorithm_version,
      'configVersion', v_run.config_version,
      'calibrationVersion', v_run.calibration_version,
      'coveragePct', v_run.coverage_pct,
      'coverageLabel', v_run.coverage_label,
      'participantCount', v_run.participant_count,
      'usableSignalCount', v_run.usable_signal_count,
      'planCount', v_run.pluka_plan_count,
      'genericCount', v_run.generic_estimate_count,
      'readiness', v_run.readiness,
      'inputSnapshot', v_run.input_snapshot,
      'peloton', v_run.peloton,
      'observations', v_run.observations
    ),
    'waves', coalesce((
      select jsonb_agg(jsonb_build_object(
        'startWaveId', ws.start_wave_id,
        'name', w.name,
        'startDatetime', w.start_datetime,
        'participantCount', ws.participant_count,
        'coveragePct', ws.coverage_pct,
        'dispersionLabel', ws.dispersion_label,
        'basis', ws.metrics -> 'basis') order by w.sort_order, w.id)
      from public.race_intelligence_wave_summaries ws
      join public.race_start_waves w on w.id = ws.start_wave_id
      where ws.run_id = v_run.id and ws.participant_count >= 10), '[]'::jsonb),
    'flows', coalesce((
      select jsonb_agg(flow order by flow ->> 'sortOrder', flow ->> 'raceWaypointId')
      from (
        select jsonb_build_object(
          'raceWaypointId', wp.id,
          'name', wp.name,
          'type', wp.waypoint_type,
          'distanceKm', wp.distance_km,
          'sortOrder', lpad(wp.sort_order::text, 5, '0'),
          'modeledCount', max(f.modeled_count),
          'coveragePct', max(f.coverage_pct),
          'bucketMinutes', max(f.bucket_minutes),
          'summary', (
            select s -> 'summary' from jsonb_array_elements(v_run.flow_summaries) s
            where s ->> 'raceWaypointId' = wp.id::text limit 1),
          'buckets', jsonb_agg(jsonb_build_object(
            'start', f.time_bucket_start,
            'expectedCount', f.expected_count,
            'lowerEstimate', f.lower_estimate,
            'upperEstimate', f.upper_estimate) order by f.time_bucket_start)
        ) as flow
        from public.race_intelligence_waypoint_flows f
        join public.race_waypoints wp on wp.id = f.race_waypoint_id
        where f.run_id = v_run.id
        group by wp.id
      ) flows), '[]'::jsonb),
    'cutoffs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'raceCutoffId', c.id,
        'raceWaypointId', c.race_waypoint_id,
        'waypointName', wp.name,
        'cutoffDatetime', c.cutoff_datetime,
        'basis', c.basis,
        'sensitivity', cs.sensitivity,
        'participantCount', cs.participant_count,
        'marginBuckets', cs.margin_buckets,
        'waves', coalesce((
          select jsonb_agg(jsonb_build_object(
            'startWaveId', w.id, 'name', w.name,
            'lowMarginPct', (cs.wave_breakdown -> w.id::text ->> 'lowMarginPct')::numeric,
            'sensitivity', cs.wave_breakdown -> w.id::text ->> 'sensitivity') order by w.sort_order, w.id)
          from public.race_start_waves w
          where w.race_id = p_race_id
            and cs.wave_breakdown ? w.id::text
            and (cs.wave_breakdown -> w.id::text ->> 'participantCount')::integer >= 10), '[]'::jsonb)
      ) order by wp.sort_order, c.id)
      from public.race_intelligence_cutoff_summaries cs
      join public.race_cutoffs c on c.id = cs.race_cutoff_id
      join public.race_waypoints wp on wp.id = c.race_waypoint_id
      where cs.run_id = v_run.id and cs.participant_count >= 10), '[]'::jsonb),
    'weather', coalesce((
      select jsonb_agg(jsonb_build_object(
        'raceWaypointId', wp.id,
        'name', wp.name,
        'distanceKm', wp.distance_km,
        'conditionType', e.condition_type,
        'startDatetime', e.start_datetime,
        'endDatetime', e.end_datetime,
        'expectedExposedPct', e.expected_exposed_pct,
        'lowerExposedCount', e.lower_exposed_count,
        'upperExposedCount', e.upper_exposed_count,
        'modeledParticipantCount', e.modeled_participant_count,
        'coveragePct', e.coverage_pct,
        'summary', e.weather_summary,
        'providerUpdatedAt', e.provider_updated_at,
        'waves', coalesce((
          select jsonb_agg(jsonb_build_object(
            'startWaveId', w.id, 'name', w.name,
            'expectedExposedPct', (e.wave_breakdown -> w.id::text ->> 'expectedExposedPct')::numeric)
            order by w.sort_order, w.id)
          from public.race_start_waves w
          where w.race_id = p_race_id
            and e.wave_breakdown ? w.id::text
            and (e.wave_breakdown -> w.id::text ->> 'participantCount')::integer >= 10), '[]'::jsonb)
      ) order by wp.sort_order, e.start_datetime, e.id)
      from public.race_intelligence_weather_exposures e
      join public.race_waypoints wp on wp.id = e.race_waypoint_id
      where e.run_id = v_run.id and e.modeled_participant_count >= 10), '[]'::jsonb),
    -- §87, §88 (0135) : la nuit sur un tronçon, nommé par ses deux points.
    'weatherSegments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'raceSegmentId', s.id,
        'fromName', a.name,
        'toName', b.name,
        'fromDistanceKm', a.distance_km,
        'toDistanceKm', b.distance_km,
        'conditionType', e.condition_type,
        'startDatetime', e.start_datetime,
        'endDatetime', e.end_datetime,
        'expectedExposedPct', e.expected_exposed_pct,
        'lowerExposedCount', e.lower_exposed_count,
        'upperExposedCount', e.upper_exposed_count,
        'modeledParticipantCount', e.modeled_participant_count,
        'coveragePct', e.coverage_pct,
        'summary', e.weather_summary,
        'providerUpdatedAt', e.provider_updated_at,
        'waves', coalesce((
          select jsonb_agg(jsonb_build_object(
            'startWaveId', w.id, 'name', w.name,
            'expectedExposedPct', (e.wave_breakdown -> w.id::text ->> 'expectedExposedPct')::numeric)
            order by w.sort_order, w.id)
          from public.race_start_waves w
          where w.race_id = p_race_id
            and e.wave_breakdown ? w.id::text
            and (e.wave_breakdown -> w.id::text ->> 'participantCount')::integer >= 10), '[]'::jsonb)
      ) order by s.sort_order, e.start_datetime, e.id)
      from public.race_intelligence_weather_exposures e
      join public.race_segments s on s.id = e.race_segment_id
      join public.race_waypoints a on a.id = s.from_waypoint_id
      join public.race_waypoints b on b.id = s.to_waypoint_id
      where e.run_id = v_run.id and e.race_waypoint_id is null
        and e.modeled_participant_count >= 10), '[]'::jsonb)
  );
end;
$$;

comment on table public.race_intelligence_weather_exposures is
  'Exposition agrégée d''un point ou d''un tronçon à une Condition (RI15, 0133 ; §87, 0135) : part attendue du peloton, bornes, dénominateur, faits de la prévision. Jamais une décision.';

commit;
