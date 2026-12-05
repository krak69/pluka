-- PLUKA — Race Intelligence : exposition à la nuit (RI15)
-- Référence : migration 0133 ; RACE_INTELLIGENCE §85, §86, §137, §156 ;
-- 03_PRIVACY_RLS §70, §71 ; RI29.
--
-- Le snapshot porte le lieu des points ; le run enregistre ses expositions ;
-- l'organisation les lit par la RPC, sans vague de moins de 10.

begin;

create extension if not exists pgtap;

select plan(12);

\ir _personas.psql

update public.races set start_datetime = now() + interval '7 days'
where id = 'aaaaaaaa-0000-4000-8000-000000000013';
update public.race_waypoints set latitude = 45.9237, longitude = 6.8694, altitude_m = 1035
where id = 'aaaaaaaa-0000-4000-8000-000000000022';
insert into public.race_start_waves (id, race_id, name, start_datetime, sort_order) values
  ('aaaaaaaa-0000-4000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Vague élite', now() + interval '7 days', 1),
  ('aaaaaaaa-0000-4000-8000-0000000000a2', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Vague 2', now() + interval '7 days 30 minutes', 2);

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select public.admin_set_race_intelligence_pilot('aaaaaaaa-0000-4000-8000-000000000001', true);
reset role;

-- ------------------------------------------------------------
-- Snapshot du worker : le lieu des points
-- ------------------------------------------------------------

set local role service_role;
select is(
  (select wp -> 'latitude'
   from jsonb_array_elements(
     public.worker_race_intelligence_input('aaaaaaaa-0000-4000-8000-000000000013') -> 'waypoints') wp
   where wp ->> 'id' = 'aaaaaaaa-0000-4000-8000-000000000022'),
  '45.923700'::jsonb,
  'RI-W-01 — le snapshot porte la latitude du point');
select is(
  (select wp -> 'altitudeM'
   from jsonb_array_elements(
     public.worker_race_intelligence_input('aaaaaaaa-0000-4000-8000-000000000013') -> 'waypoints') wp
   where wp ->> 'id' = 'aaaaaaaa-0000-4000-8000-000000000022'),
  '1035'::jsonb,
  'RI-W-02 — et son altitude');

-- ------------------------------------------------------------
-- Le run et ses expositions
-- ------------------------------------------------------------

\set run '{"status": "ok", "metadata": {"mode": "beta", "inputHash": "hash-w1", "algorithmVersion": "race-intelligence-v1-beta.2", "configVersion": "ri-config-beta.2", "calibrationVersion": null}, "coverage": {"participantCount": 120, "usableSignalCount": 60, "planCount": 40, "genericCount": 60, "coveragePct": 50, "coverageLabel": "good", "primaryProvider": null}, "readiness": {"peloton": false, "flows": true, "cutoffs": false, "weatherExposure": true}, "inputSnapshot": {"performanceProviderCounts": {"itra": 0, "utmb": 0}, "primaryProvider": null, "bucketMinutes": 30}, "peloton": null, "observations": [], "issues": [], "waveSummaries": [], "waypointFlows": [], "cutoffSummaries": [], "weatherExposures": [{"raceWaypointId": "aaaaaaaa-0000-4000-8000-000000000022", "conditionType": "night", "startDatetime": "2027-06-12T19:20:00Z", "endDatetime": "2027-06-13T03:50:00Z", "expectedExposedCount": 81.4, "lowerExposedCount": 74, "upperExposedCount": 89, "expectedExposedPct": 67.83, "modeledParticipantCount": 120, "coveragePct": 50, "waveBreakdown": {"aaaaaaaa-0000-4000-8000-0000000000a1": {"participantCount": 4, "expectedExposedPct": 25}, "aaaaaaaa-0000-4000-8000-0000000000a2": {"participantCount": 116, "expectedExposedPct": 69.3}}, "summary": {"temperatureMinC": 3, "temperatureMaxC": 6, "apparentTemperatureMinC": -1, "windMaxKmh": 25, "gustMaxKmh": 40, "precipitationMm": 0.4, "precipitationProbabilityMaxPct": 30, "hours": 9}, "provider": "open-meteo", "providerUpdatedAt": "2027-06-05T06:00:00Z"}], "startedAt": "2027-06-05T08:00:00Z"}'

select is(
  (public.worker_record_race_intelligence_run('aaaaaaaa-0000-4000-8000-000000000013', :'run'::jsonb, '[]'::jsonb) ->> 'created')::boolean,
  true,
  'RI-W-03 — le run se crée avec son exposition');
reset role;

select is(
  (select count(*) from public.race_intelligence_weather_exposures e
    join public.race_intelligence_runs r on r.id = e.run_id
   where r.input_hash = 'hash-w1'),
  1::bigint,
  'RI-W-04 — une exposition enregistrée');
select ok(
  (select e.modeled_participant_count = 120 and e.lower_exposed_count = 74
          and e.upper_exposed_count = 89 and e.provider = 'open-meteo'
          and e.condition_type = 'night'
   from public.race_intelligence_weather_exposures e
   join public.race_intelligence_runs r on r.id = e.run_id
   where r.input_hash = 'hash-w1'),
  'RI-W-05 — §137 : bornes, dénominateur et fournisseur');
select throws_ok(
  $$ insert into public.race_intelligence_weather_exposures
       (run_id, race_waypoint_id, condition_type, start_datetime, end_datetime,
        expected_exposed_pct, weather_summary)
     select r.id, 'aaaaaaaa-0000-4000-8000-000000000022', 'night', now(), now() + interval '1 hour',
            10, '[1, 2]'::jsonb
     from public.race_intelligence_runs r where r.input_hash = 'hash-w1' $$,
  '23514', null,
  'RI-W-06 — AGENTS §78 : un résumé qui n''est pas un objet est refusé');

-- ------------------------------------------------------------
-- Lecture organisateur
-- ------------------------------------------------------------

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select is(
  jsonb_array_length(public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') -> 'weather'),
  1,
  'RI-W-07 — un viewer de l''organisation pilote lit l''exposition');
select is(
  public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') -> 'weather' -> 0 ->> 'name',
  'Col du Test',
  'RI-W-08 — nommée par le point de la course');
select is(
  (select jsonb_agg(w ->> 'name')
   from jsonb_array_elements(
     public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') -> 'weather' -> 0 -> 'waves') w),
  '["Vague 2"]'::jsonb,
  'RI-W-09 — RI29 : la vague de 4 n''apparaît pas');
select is(
  public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') -> 'weather' -> 0 -> 'summary' ->> 'gustMaxKmh',
  '40',
  'RI-W-10 — les faits de la prévision');
select throws_ok(
  $$ select id from public.race_intelligence_weather_exposures $$,
  '42501', null,
  'RI-W-11 — la table reste fermée : la RPC seulement');

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'RI-W-12 — Org B ne lit pas l''exposition d''Org A');

reset role;

select * from finish();
rollback;
