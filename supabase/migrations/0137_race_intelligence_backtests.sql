-- PLUKA — Race Intelligence RI17 : backtests pilote
-- Référence : RACE_INTELLIGENCE §120 à §123, §132, §195.5 ; 03_PRIVACY_RLS §78 ;
-- 02_DATA_MODEL (race_intelligence_backtests).
--
-- Après la course, l'équipe PLUKA confronte la dernière prévision calculée
-- avant le départ aux passages réels qu'elle a le droit d'utiliser. Seuls des
-- agrégats sont conservés : l'histogramme des passages par point, à 5 min, et
-- les mesures de §122 et §123. Le fichier importé n'est jamais stocké, ni
-- aucune ligne par coureur. Les rapports ne sont lisibles que par un
-- pluka_admin : ils servent la calibration (RI18), pas l'organisation.

begin;

create table private.race_intelligence_backtests (
  id uuid primary key default gen_random_uuid(),
  race_id uuid not null references public.races(id) on delete cascade,
  -- La prévision comparée : la dernière analyse terminée avant le départ.
  run_id uuid not null references public.race_intelligence_runs(id) on delete cascade,
  backtest_version text not null check (length(backtest_version) between 1 and 64),
  -- D'où viennent les passages réels, et l'assurance de pouvoir s'en servir (§121).
  source_label text not null check (length(btrim(source_label)) between 3 and 300),
  rights_confirmed_at timestamptz not null default now(),
  row_count integer not null check (row_count >= 10),
  report jsonb not null check (jsonb_typeof(report) = 'object'),
  created_by_user_id uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index race_intelligence_backtests_race_idx
  on private.race_intelligence_backtests (race_id, created_at desc);
create index race_intelligence_backtests_run_idx
  on private.race_intelligence_backtests (run_id);

revoke all on private.race_intelligence_backtests from public, anon, authenticated;

comment on table private.race_intelligence_backtests is
  'Backtests pilote de Race Intelligence (RI17, 0137) : prévision avant départ face aux passages réels agrégés. Aucun identifiant de coureur, aucun fichier source. Lecture pluka_admin par RPC seulement.';

-- ------------------------------------------------------------
-- La prévision à confronter, et ce qu'il faut pour lire le fichier
-- ------------------------------------------------------------

create or replace function private.race_intelligence_backtest_run(p_race_id uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select r.id
  from public.race_intelligence_runs r
  join public.races ra on ra.id = r.race_id
  where r.race_id = p_race_id
    and r.status = 'completed'
    and r.completed_at <= ra.start_datetime
  order by r.completed_at desc, r.id
  limit 1;
$$;

revoke all on function private.race_intelligence_backtest_run(uuid) from public, anon, authenticated;

create or replace function public.admin_race_intelligence_backtest_input(p_race_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_race public.races%rowtype;
  v_run public.race_intelligence_runs%rowtype;
begin
  perform private.assert_pluka_admin('race_intelligence.backtest');

  select * into v_race from public.races where id = p_race_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into v_run
  from public.race_intelligence_runs
  where id = private.race_intelligence_backtest_run(p_race_id);

  return jsonb_build_object(
    'raceId', v_race.id,
    'name', v_race.name,
    'startDatetime', v_race.start_datetime,
    'timezone', v_race.timezone,
    'waypoints', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'distanceKm', w.distance_km)
        order by w.sort_order, w.id)
      from public.race_waypoints w where w.race_id = p_race_id), '[]'::jsonb),
    'waves', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'startDatetime', s.start_datetime)
        order by s.sort_order, s.id)
      from public.race_start_waves s where s.race_id = p_race_id), '[]'::jsonb),
    'run', case when v_run.id is null then null else jsonb_build_object(
      'id', v_run.id,
      'completedAt', v_run.completed_at,
      'mode', v_run.mode,
      'algorithmVersion', v_run.algorithm_version,
      'configVersion', v_run.config_version,
      'calibrationVersion', v_run.calibration_version,
      'flows', coalesce((
        select jsonb_agg(flow order by flow ->> 'raceWaypointId')
        from (
          select jsonb_build_object(
            'raceWaypointId', f.race_waypoint_id,
            'bucketMinutes', min(f.bucket_minutes),
            'modeledCount', coalesce(max(f.modeled_count), 0),
            'buckets', jsonb_agg(jsonb_build_object(
              'start', f.time_bucket_start,
              'expectedCount', f.expected_count,
              'lowerEstimate', coalesce(f.lower_estimate, f.expected_count),
              'upperEstimate', coalesce(f.upper_estimate, f.expected_count))
              order by f.time_bucket_start)) as flow
          from public.race_intelligence_waypoint_flows f
          where f.run_id = v_run.id
          group by f.race_waypoint_id
        ) flows), '[]'::jsonb),
      'cutoffs', coalesce((
        select jsonb_agg(jsonb_build_object(
          'raceCutoffId', c.race_cutoff_id,
          'raceWaypointId', rc.race_waypoint_id,
          'cutoffDatetime', rc.cutoff_datetime,
          'basis', rc.basis,
          'forecastPct', jsonb_build_object(
            'comfortable', coalesce((c.margin_buckets -> 'comfortable' ->> 'expectedPct')::numeric, 0),
            'watch', coalesce((c.margin_buckets -> 'watch' ->> 'expectedPct')::numeric, 0),
            'critical', coalesce((c.margin_buckets -> 'critical' ->> 'expectedPct')::numeric, 0),
            'beyond', coalesce((c.margin_buckets -> 'beyond' ->> 'expectedPct')::numeric, 0)))
          order by rc.cutoff_datetime, c.race_cutoff_id)
        from public.race_intelligence_cutoff_summaries c
        join public.race_cutoffs rc on rc.id = c.race_cutoff_id
        where c.run_id = v_run.id), '[]'::jsonb)
    ) end
  );
end;
$$;

comment on function public.admin_race_intelligence_backtest_input(uuid) is
  'RI17 (0137) : la course, ses points et vagues, et la dernière prévision terminée avant le départ. Réservé à un pluka_admin.';

-- ------------------------------------------------------------
-- Enregistrer, lire, retirer un rapport
-- ------------------------------------------------------------

create or replace function public.admin_record_race_intelligence_backtest(
  p_race_id uuid,
  p_run_id uuid,
  p_source_label text,
  p_rights_confirmed boolean,
  p_row_count integer,
  p_report jsonb
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.assert_pluka_admin('race_intelligence.backtest');

  if not exists (select 1 from public.races where id = p_race_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  -- Seule la prévision figée avant le départ se confronte au réel.
  if p_run_id is distinct from private.race_intelligence_backtest_run(p_race_id) then
    raise exception 'BACKTEST_RUN_MISMATCH' using errcode = '55000';
  end if;
  if p_rights_confirmed is not true then
    raise exception 'BACKTEST_RIGHTS_REQUIRED' using errcode = '22023';
  end if;
  if p_report is null or p_report ->> 'version' is null then
    raise exception 'BACKTEST_REPORT_INVALID' using errcode = '22023';
  end if;

  insert into private.race_intelligence_backtests (
    race_id, run_id, backtest_version, source_label, row_count, report, created_by_user_id
  ) values (
    p_race_id, p_run_id, p_report ->> 'version', btrim(p_source_label), p_row_count, p_report,
    (select auth.uid())
  )
  returning id into v_id;

  perform private.record_audit('race_intelligence.backtest_record', 'races', p_race_id,
    jsonb_build_object('backtestId', v_id, 'runId', p_run_id, 'rowCount', p_row_count));
  return v_id;
end;
$$;

comment on function public.admin_record_race_intelligence_backtest(uuid, uuid, text, boolean, integer, jsonb) is
  'RI17 (0137) : enregistre un rapport de backtest agrégé, contre la dernière prévision avant départ. Droits d''usage confirmés ; journalisé ; pluka_admin.';

create or replace function public.admin_race_intelligence_backtests(p_race_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_pluka_admin('race_intelligence.backtest');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', b.id,
      'runId', b.run_id,
      'runCompletedAt', r.completed_at,
      'algorithmVersion', r.algorithm_version,
      'configVersion', r.config_version,
      'calibrationVersion', r.calibration_version,
      'version', b.backtest_version,
      'sourceLabel', b.source_label,
      'rowCount', b.row_count,
      'createdAt', b.created_at,
      'report', b.report)
      order by b.created_at desc, b.id)
    from private.race_intelligence_backtests b
    join public.race_intelligence_runs r on r.id = b.run_id
    where b.race_id = p_race_id), '[]'::jsonb);
end;
$$;

comment on function public.admin_race_intelligence_backtests(uuid) is
  'RI17 (0137) : les rapports de backtest d''une course, du plus récent au plus ancien. pluka_admin.';

create or replace function public.admin_delete_race_intelligence_backtest(p_backtest_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_race uuid;
begin
  perform private.assert_pluka_admin('race_intelligence.backtest');
  delete from private.race_intelligence_backtests where id = p_backtest_id
  returning race_id into v_race;
  if v_race is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  perform private.record_audit('race_intelligence.backtest_delete', 'races', v_race,
    jsonb_build_object('backtestId', p_backtest_id));
end;
$$;

comment on function public.admin_delete_race_intelligence_backtest(uuid) is
  'RI17 (0137) : retire un rapport de backtest (source erronée, droits retirés). Journalisé ; pluka_admin.';

revoke all on function public.admin_race_intelligence_backtest_input(uuid) from public, anon;
revoke all on function public.admin_record_race_intelligence_backtest(uuid, uuid, text, boolean, integer, jsonb) from public, anon;
revoke all on function public.admin_race_intelligence_backtests(uuid) from public, anon;
revoke all on function public.admin_delete_race_intelligence_backtest(uuid) from public, anon;
grant execute on function public.admin_race_intelligence_backtest_input(uuid) to authenticated;
grant execute on function public.admin_record_race_intelligence_backtest(uuid, uuid, text, boolean, integer, jsonb) to authenticated;
grant execute on function public.admin_race_intelligence_backtests(uuid) to authenticated;
grant execute on function public.admin_delete_race_intelligence_backtest(uuid) to authenticated;

commit;
