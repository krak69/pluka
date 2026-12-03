-- PLUKA — Conditions d'une sortie
-- Référence : migration 0124 · WEATHER_CONDITIONS §6, §12, §16, §21, §29, §89,
-- §90, §103 · 00_PRODUCT_SPEC §19.4 · 03_PRIVACY_RLS §50
--
-- 1. Le coureur demande une prévision pour sa sortie : une fois par état de
--    la sortie et par tranche de 10 minutes ; refusée sans heure, sans durée,
--    hors de la fenêtre J-14, ou pour la sortie d'un autre.
-- 2. Le worker lit la timeline de la sortie et place des points sur sa trace.
-- 3. Le run d'une sortie : un seul actif, rejouable, jamais pour une sortie
--    qui a changé d'heure ; lisible par son coureur seulement.

begin;

create extension if not exists pgtap;

select plan(23);

\ir _personas.psql

-- Le jour civil, à Paris, à `p_days` jours d'aujourd'hui ; et son instant à 08:00.
create function pg_temp.paris_day(p_days integer) returns date language sql as $$
  select (now() at time zone 'Europe/Paris')::date + p_days
$$;
create function pg_temp.paris_at(p_days integer, p_time time) returns timestamptz language sql as $$
  select (pg_temp.paris_day(p_days) + p_time) at time zone 'Europe/Paris'
$$;

create function pg_temp.points(p_aid_elapsed integer) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('name', 'Départ', 'pointType', 'start', 'distanceKm', 0,
      'latitude', 45.9, 'longitude', 6.1, 'altitudeM', 800, 'plannedElapsedSeconds', 0),
    jsonb_build_object('name', 'Ravito', 'pointType', 'aid', 'distanceKm', 9,
      'latitude', 45.95, 'longitude', 6.15, 'altitudeM', 1100,
      'plannedElapsedSeconds', p_aid_elapsed),
    jsonb_build_object('name', 'Arrivée', 'pointType', 'finish', 'distanceKm', 18,
      'latitude', 46.0, 'longitude', 6.2, 'altitudeM', 820, 'plannedElapsedSeconds', 7200)
  )
$$;

create function pg_temp.outing(p_id uuid, p_days integer, p_start time, p_duration integer)
returns uuid language sql as $$
  select public.create_outing(
    jsonb_build_object(
      'id', p_id,
      'name', 'Boucle du plateau',
      'plannedDate', pg_temp.paris_day(p_days),
      'plannedStartAt', case when p_start is null then null else pg_temp.paris_at(p_days, p_start) end,
      'timezone', 'Europe/Paris',
      'plannedDurationSeconds', p_duration,
      'distanceKm', 18
    ),
    'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.15 45.95 1100, 6.2 46.0 820)',
    pg_temp.points(3900),
    null
  )
$$;

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select pg_temp.outing('bbbbbbbb-0000-4000-8000-0000000009f2', 2, '08:00', 7200);
select pg_temp.outing('bbbbbbbb-0000-4000-8000-0000000009f3', 2, null, 7200);
select pg_temp.outing('bbbbbbbb-0000-4000-8000-0000000009f4', 2, '08:00', null);
select pg_temp.outing('bbbbbbbb-0000-4000-8000-0000000009f5', 20, '08:00', 7200);
select pg_temp.outing('bbbbbbbb-0000-4000-8000-0000000009f6', -1, '08:00', 7200);

-- ============================================================
-- 1. La demande du coureur
-- ============================================================

select is(
  public.request_outing_weather_refresh('bbbbbbbb-0000-4000-8000-0000000009f2'),
  'queued',
  'OUT-WX — la première demande part au worker'
);

select is(
  public.request_outing_weather_refresh('bbbbbbbb-0000-4000-8000-0000000009f2'),
  'already_queued',
  'OUT-WX — une seconde demande pour la même sortie attend la première'
);

reset role;

select results_eq(
  $$ select event_type, aggregate_type, payload - 'idempotencyKey'
     from private.outbox_events
     where aggregate_id = 'bbbbbbbb-0000-4000-8000-0000000009f2' $$,
  $$ values ('weather.refresh', 'outing',
       '{"outingId": "bbbbbbbb-0000-4000-8000-0000000009f2"}'::jsonb) $$,
  'OUT-WX — l''événement ne porte que la sortie : ni coureur, ni heures'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select public.update_outing(
  'bbbbbbbb-0000-4000-8000-0000000009f2',
  jsonb_build_object(
    'name', 'Boucle du plateau',
    'plannedDate', pg_temp.paris_day(2),
    'plannedStartAt', pg_temp.paris_at(2, '09:00'),
    'plannedDurationSeconds', 7200
  ),
  pg_temp.points(4200)
);

select is(
  public.request_outing_weather_refresh('bbbbbbbb-0000-4000-8000-0000000009f2'),
  'queued',
  'OUT-WX — une sortie modifiée a sa nouvelle demande tout de suite'
);

select throws_ok(
  $$ select public.request_outing_weather_refresh('bbbbbbbb-0000-4000-8000-0000000009f3') $$,
  '22023', 'NO_START',
  'OUT-WX — W05 : sans heure de départ, rien n''est demandé'
);

select throws_ok(
  $$ select public.request_outing_weather_refresh('bbbbbbbb-0000-4000-8000-0000000009f4') $$,
  '22023', 'NO_DURATION',
  'OUT-WX — sans durée, ses passages sont inconnus : rien n''est demandé'
);

select throws_ok(
  $$ select public.request_outing_weather_refresh('bbbbbbbb-0000-4000-8000-0000000009f5') $$,
  '22023', 'OUTSIDE_WINDOW',
  'OUT-WX — W01 : à J-20, rien n''est demandé'
);

select throws_ok(
  $$ select public.request_outing_weather_refresh('bbbbbbbb-0000-4000-8000-0000000009f6') $$,
  '22023', 'OUTSIDE_WINDOW',
  'OUT-WX — une sortie passée ne reçoit pas de prévision'
);

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select throws_ok(
  $$ select public.request_outing_weather_refresh('bbbbbbbb-0000-4000-8000-0000000009f2') $$,
  '42501', 'sortie inaccessible',
  'OUT-WX — B ne demande rien pour la sortie de A'
);

reset role;

select ok(
  not has_function_privilege('anon', 'public.request_outing_weather_refresh(uuid)', 'execute'),
  'OUT-WX — la demande est fermée aux anonymes'
);

select ok(
  not has_function_privilege('authenticated', 'public.worker_weather_outing(uuid)', 'execute')
  and not has_function_privilege('authenticated',
    'public.worker_outing_trace_positions(uuid, numeric[])', 'execute')
  and not has_function_privilege('authenticated',
    'public.worker_record_outing_weather_run(jsonb, jsonb, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.worker_weather_outing(uuid)', 'execute'),
  'OUT-WX — les fonctions du worker sont réservées à service_role'
);

-- ============================================================
-- 2. La timeline et la trace
-- ============================================================

select results_eq(
  $$ select p ->> 'kind', p ->> 'label', (p ->> 'elapsedSeconds')::integer
     from jsonb_array_elements(
       public.worker_weather_outing('bbbbbbbb-0000-4000-8000-0000000009f2') -> 'points'
     ) with ordinality as x(p, n)
     order by n $$,
  $$ values ('start', 'Départ', 0), ('aid_station', 'Ravito', 4200), ('finish', 'Arrivée', 7200) $$,
  'OUT-WX — la timeline donne les points dans l''ordre, le ravito lu comme une course'
);

select is(
  (select jsonb_build_object('start', (t ->> 'startAt')::timestamptz = pg_temp.paris_at(2, '09:00'),
     'geometryKey', t ->> 'geometryKey', 'timezone', t ->> 'timezone', 'duration', t -> 'durationSeconds')
   from public.worker_weather_outing('bbbbbbbb-0000-4000-8000-0000000009f2') t),
  '{"start": true, "geometryKey": "outing:bbbbbbbb-0000-4000-8000-0000000009f2",
    "timezone": "Europe/Paris", "duration": 7200}'::jsonb,
  'OUT-WX — la timeline porte le départ modifié, la trace, le fuseau et la durée'
);

select is(
  public.worker_weather_outing('bbbbbbbb-0000-4000-8000-0000000009ff'),
  null,
  'OUT-WX — une sortie inconnue n''a pas de timeline'
);

select results_eq(
  $$ select latitude, longitude, altitude_m
     from public.worker_outing_trace_positions('bbbbbbbb-0000-4000-8000-0000000009f2',
       array[0, 18]::numeric[])
     order by distance_km $$,
  $$ values (45.9::numeric, 6.1::numeric, 800), (46.0::numeric, 6.2::numeric, 820) $$,
  'OUT-WX — le début et la fin de la trace tombent sur le départ et l''arrivée'
);

select ok(
  (select latitude > 45.9 and latitude < 46.0 and altitude_m between 800 and 1100
   from public.worker_outing_trace_positions('bbbbbbbb-0000-4000-8000-0000000009f2',
     array[6]::numeric[])),
  'OUT-WX — un point au km 6 est placé sur la trace, avec l''altitude du parcours'
);

-- ============================================================
-- 3. Le run
-- ============================================================

create function pg_temp.run(p_fetched text, p_completeness text, p_start timestamptz)
returns jsonb language sql as $$
  select jsonb_build_object(
    'outingId', 'bbbbbbbb-0000-4000-8000-0000000009f2',
    'startAt', p_start,
    'timezone', 'Europe/Paris',
    'provider', 'open-meteo', 'providerModel', 'best_match',
    'providerConfigVersion', 'open-meteo-1', 'normalizerVersion', 'normalizer-1',
    'conditionsEngineVersion', 'conditions-engine-1.0.0',
    'routePointsVersion', 'outing-route-points-1.0.0',
    'astronomyVersion', 'astronomy-noaa-1.0.0',
    'inputHash', repeat('a', 64),
    'fetchedAt', p_fetched,
    'completeness', p_completeness,
    'failureCode', case when p_completeness = 'failed' then 'provider_timeout' end,
    'inputSnapshot', jsonb_build_object('startAt', p_start)
  )
$$;

create function pg_temp.run_points() returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('pointKey', 'wp-ravito',
      'outingWaypointId', (select id from public.outing_waypoints
        where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f2' and point_type = 'aid'),
      'latitude', 45.95, 'longitude', 6.15, 'routeAltitudeM', 1100,
      'plannedDatetime', pg_temp.paris_at(2, '10:10'), 'distanceKm', 9, 'elapsedSeconds', 4200,
      'temperatureC', 6.5, 'weatherCode', 'rain', 'fetchedAt', '2026-01-01T08:00:00Z'),
    jsonb_build_object('pointKey', 'weather-mid-seg-01-01',
      'outingWaypointId', null,
      'latitude', 45.92, 'longitude', 6.12, 'routeAltitudeM', 950,
      'plannedDatetime', pg_temp.paris_at(2, '09:35'), 'distanceKm', 4.5, 'elapsedSeconds', 2100,
      'temperatureC', 7, 'weatherCode', 'cloudy', 'fetchedAt', '2026-01-01T08:00:00Z')
  )
$$;

create temporary table first_run as
select public.worker_record_outing_weather_run(
  pg_temp.run('2026-01-01T08:00:00Z', 'complete', pg_temp.paris_at(2, '09:00')),
  pg_temp.run_points(), '[]'::jsonb) as id;

select results_eq(
  $$ select r.scope::text, r.status::text, r.outing_id, r.race_plan_id is null,
            r.sampling_config_version
     from public.weather_forecast_runs r join first_run f on f.id = r.id $$,
  $$ values ('outing', 'active', 'bbbbbbbb-0000-4000-8000-0000000009f2'::uuid, true,
             'outing-route-points-1.0.0') $$,
  'OUT-WX — le run d''une sortie est enregistré, actif, avec ses versions'
);

select results_eq(
  $$ select p.point_key, p.outing_waypoint_id is not null, p.race_waypoint_id is null
     from public.weather_forecast_points p join first_run f on f.id = p.weather_run_id
     order by p.planned_datetime $$,
  $$ values ('weather-mid-seg-01-01', false, true), ('wp-ravito', true, true) $$,
  'OUT-WX — un point de la sortie garde son lien, un point de la trace n''en a pas'
);

select is(
  public.worker_record_outing_weather_run(
    pg_temp.run('2026-01-01T08:00:00Z', 'complete', pg_temp.paris_at(2, '09:00')),
    pg_temp.run_points(), '[]'::jsonb),
  (select id from first_run),
  'OUT-WX — rejouer le même calcul rend le même run'
);

select public.worker_record_outing_weather_run(
  pg_temp.run('2026-01-01T11:00:00Z', 'partial', pg_temp.paris_at(2, '09:00')),
  pg_temp.run_points(), '[]'::jsonb);
select public.worker_record_outing_weather_run(
  pg_temp.run('2026-01-01T14:00:00Z', 'failed', pg_temp.paris_at(2, '09:00')),
  '[]'::jsonb, '[]'::jsonb);

select results_eq(
  $$ select status::text, fetched_at, (select count(*) from public.weather_forecast_points p
                                        where p.weather_run_id = r.id)
     from public.weather_forecast_runs r
     where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f2'
     order by fetched_at $$,
  $$ values ('stale', '2026-01-01T08:00:00Z'::timestamptz, 2::bigint),
            ('active', '2026-01-01T11:00:00Z'::timestamptz, 2::bigint),
            ('failed', '2026-01-01T14:00:00Z'::timestamptz, 0::bigint) $$,
  'OUT-WX — le nouveau run devient l''actif ; un échec est gardé, sans remplacer l''actif'
);

select is(
  public.worker_record_outing_weather_run(
    pg_temp.run('2026-01-01T17:00:00Z', 'complete', pg_temp.paris_at(2, '08:00')),
    pg_temp.run_points(), '[]'::jsonb),
  null,
  'OUT-WX — un run calculé pour l''ancienne heure de départ n''est pas enregistré'
);

-- ============================================================
-- RLS
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is(
  (select count(*) from public.weather_forecast_points p
   join public.weather_forecast_runs r on r.id = p.weather_run_id
   where r.outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f2'),
  4::bigint,
  'OUT-WX — A lit les prévisions de sa sortie'
);

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select is(
  (select count(*) from public.weather_forecast_runs
   where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f2')
  + (select count(*) from public.weather_forecast_points p
     where p.point_key = 'wp-ravito'),
  0::bigint,
  'OUT-WX — B ne lit ni les runs ni les prévisions de la sortie de A'
);

select * from finish();
rollback;
