-- PLUKA — Race Intelligence : exposition à la nuit par tronçon (§87, §88)
-- Référence : migration 0135 ; RACE_INTELLIGENCE §87, §88, §137 ;
-- 03_PRIVACY_RLS §70, §71 ; RI29.
--
-- Le snapshot porte les tronçons ; le run enregistre leur exposition ; une
-- exposition porte un point ou un tronçon, jamais les deux, et part avec
-- lui ; l'organisation la lit par la RPC, sans vague de moins de 10.

begin;

create extension if not exists pgtap;

select plan(14);

\ir _personas.psql

update public.races set start_datetime = now() + interval '7 days'
where id = 'aaaaaaaa-0000-4000-8000-000000000013';
insert into public.race_waypoints
  (id, race_id, name, waypoint_type, distance_km, sort_order, assistance_allowed) values
  ('aaaaaaaa-0000-4000-8000-0000000000b1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Refuge', 'aid_station', 60, 3, false);
insert into public.race_segments
  (id, race_id, from_waypoint_id, to_waypoint_id, distance_km, sort_order) values
  ('aaaaaaaa-0000-4000-8000-0000000000d1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'aaaaaaaa-0000-4000-8000-000000000022', 'aaaaaaaa-0000-4000-8000-0000000000b1', 20, 90);
insert into public.race_start_waves (id, race_id, name, start_datetime, sort_order) values
  ('aaaaaaaa-0000-4000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Vague élite', now() + interval '7 days', 1),
  ('aaaaaaaa-0000-4000-8000-0000000000a2', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Vague 2', now() + interval '7 days 30 minutes', 2);

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select public.admin_set_race_intelligence_pilot('aaaaaaaa-0000-4000-8000-000000000001', true);
reset role;

-- ------------------------------------------------------------
-- Snapshot du worker : les tronçons
-- ------------------------------------------------------------

set local role service_role;
select is(
  (select s ->> 'toWaypointId'
   from jsonb_array_elements(
     public.worker_race_intelligence_input('aaaaaaaa-0000-4000-8000-000000000013') -> 'segments') s
   where s ->> 'id' = 'aaaaaaaa-0000-4000-8000-0000000000d1'),
  'aaaaaaaa-0000-4000-8000-0000000000b1',
  'RI-S-01 — le snapshot porte le tronçon et ses deux points');

-- ------------------------------------------------------------
-- Le run et l'exposition du tronçon
-- ------------------------------------------------------------

\set run '{"status": "ok", "metadata": {"mode": "beta", "inputHash": "hash-s1", "algorithmVersion": "race-intelligence-v1-beta.3", "configVersion": "ri-config-beta.3", "calibrationVersion": null}, "coverage": {"participantCount": 120, "usableSignalCount": 60, "planCount": 40, "genericCount": 60, "coveragePct": 50, "coverageLabel": "good", "primaryProvider": null}, "readiness": {"peloton": false, "flows": true, "cutoffs": false, "weatherExposure": true}, "inputSnapshot": {"performanceProviderCounts": {"itra": 0, "utmb": 0}, "primaryProvider": null, "bucketMinutes": 30}, "peloton": null, "observations": [], "issues": [], "waveSummaries": [], "waypointFlows": [], "cutoffSummaries": [], "weatherExposures": [{"raceWaypointId": "aaaaaaaa-0000-4000-8000-000000000022", "conditionType": "night", "startDatetime": "2027-06-12T19:20:00Z", "endDatetime": "2027-06-13T03:50:00Z", "expectedExposedCount": 30, "lowerExposedCount": 24, "upperExposedCount": 36, "expectedExposedPct": 25, "modeledParticipantCount": 120, "coveragePct": 50, "waveBreakdown": {}, "summary": {"temperatureMinC": 3, "temperatureMaxC": 6, "apparentTemperatureMinC": -1, "windMaxKmh": 25, "gustMaxKmh": 40, "precipitationMm": 0.4, "precipitationProbabilityMaxPct": 30, "hours": 9}, "provider": "open-meteo", "providerUpdatedAt": "2027-06-05T06:00:00Z"}], "weatherSegmentExposures": [{"raceSegmentId": "aaaaaaaa-0000-4000-8000-0000000000d1", "fromWaypointId": "aaaaaaaa-0000-4000-8000-000000000022", "toWaypointId": "aaaaaaaa-0000-4000-8000-0000000000b1", "conditionType": "night", "startDatetime": "2027-06-12T19:25:00Z", "endDatetime": "2027-06-13T03:45:00Z", "expectedExposedCount": 97.4, "lowerExposedCount": 90, "upperExposedCount": 104, "expectedExposedPct": 81.17, "modeledParticipantCount": 120, "coveragePct": 50, "waveBreakdown": {"aaaaaaaa-0000-4000-8000-0000000000a1": {"participantCount": 4, "expectedExposedPct": 60}, "aaaaaaaa-0000-4000-8000-0000000000a2": {"participantCount": 116, "expectedExposedPct": 82}}, "summary": {"temperatureMinC": 1, "temperatureMaxC": 6, "apparentTemperatureMinC": -3, "windMaxKmh": 30, "gustMaxKmh": 45, "precipitationMm": 0.4, "precipitationProbabilityMaxPct": 30, "hours": 9}, "provider": "open-meteo", "providerUpdatedAt": "2027-06-05T06:00:00Z"}], "startedAt": "2027-06-05T08:00:00Z"}'

select is(
  (public.worker_record_race_intelligence_run('aaaaaaaa-0000-4000-8000-000000000013', :'run'::jsonb, '[]'::jsonb) ->> 'created')::boolean,
  true,
  'RI-S-02 — le run se crée avec ses expositions de point et de tronçon');
reset role;

select ok(
  (select e.race_waypoint_id is null and e.modeled_participant_count = 120
          and e.lower_exposed_count = 90 and e.upper_exposed_count = 104
   from public.race_intelligence_weather_exposures e
   join public.race_intelligence_runs r on r.id = e.run_id
   where r.input_hash = 'hash-s1' and e.race_segment_id = 'aaaaaaaa-0000-4000-8000-0000000000d1'),
  'RI-S-03 — §137 : l''exposition du tronçon, sans point, avec bornes et dénominateur');
select is(
  (select count(*) from public.race_intelligence_weather_exposures e
   join public.race_intelligence_runs r on r.id = e.run_id where r.input_hash = 'hash-s1'),
  2::bigint,
  'RI-S-04 — une exposition au point, une au tronçon');
select throws_ok(
  $$ insert into public.race_intelligence_weather_exposures
       (run_id, race_waypoint_id, race_segment_id, condition_type, start_datetime, end_datetime,
        expected_exposed_pct)
     select r.id, 'aaaaaaaa-0000-4000-8000-000000000022', 'aaaaaaaa-0000-4000-8000-0000000000d1',
            'night', now(), now() + interval '1 hour', 10
     from public.race_intelligence_runs r where r.input_hash = 'hash-s1' $$,
  '23514', null,
  'RI-S-05 — une exposition porte un point ou un tronçon, jamais les deux');

-- ------------------------------------------------------------
-- Lecture organisateur
-- ------------------------------------------------------------

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select is(
  jsonb_array_length(public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') -> 'weatherSegments'),
  1,
  'RI-S-06 — un viewer de l''organisation pilote lit l''exposition du tronçon');
select is(
  (select s ->> 'fromName' || ' → ' || (s ->> 'toName')
   from jsonb_array_elements(
     public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') -> 'weatherSegments') s),
  'Col du Test → Refuge',
  'RI-S-07 — nommée par ses deux points');
select is(
  (select jsonb_agg(w ->> 'name')
   from jsonb_array_elements(
     public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') -> 'weatherSegments' -> 0 -> 'waves') w),
  '["Vague 2"]'::jsonb,
  'RI-S-08 — RI29 : la vague de 4 n''apparaît pas');
select is(
  public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') -> 'weatherSegments' -> 0 -> 'summary' ->> 'gustMaxKmh',
  '45',
  'RI-S-09 — les faits réunis du tronçon');
select is(
  jsonb_array_length(public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') -> 'weather'),
  1,
  'RI-S-10 — l''exposition au point reste à sa place, sans le tronçon');
select throws_ok(
  $$ select id from public.race_intelligence_weather_exposures $$,
  '42501', null,
  'RI-S-11 — la table reste fermée : la RPC seulement');
reset role;

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'RI-S-12 — Org B ne lit pas l''exposition d''Org A');
reset role;

-- ------------------------------------------------------------
-- Un point ou un tronçon supprimé emporte son exposition
-- ------------------------------------------------------------

delete from public.race_segments where id = 'aaaaaaaa-0000-4000-8000-0000000000d1';
select is(
  (select count(*) from public.race_intelligence_weather_exposures e
   join public.race_intelligence_runs r on r.id = e.run_id where r.input_hash = 'hash-s1'),
  1::bigint,
  'RI-S-13 — le tronçon supprimé emporte son exposition, sans bloquer la suppression');
insert into public.race_intelligence_weather_exposures
  (run_id, race_waypoint_id, condition_type, start_datetime, end_datetime, expected_exposed_pct)
select r.id, 'aaaaaaaa-0000-4000-8000-0000000000b1', 'night', now(), now() + interval '1 hour', 10
from public.race_intelligence_runs r where r.input_hash = 'hash-s1';
delete from public.race_waypoints where id = 'aaaaaaaa-0000-4000-8000-0000000000b1';
select ok(
  not exists (select 1 from public.race_intelligence_weather_exposures
              where race_waypoint_id = 'aaaaaaaa-0000-4000-8000-0000000000b1')
  and exists (select 1 from public.race_intelligence_runs where input_hash = 'hash-s1'),
  'RI-S-14 — un point supprimé emporte aussi son exposition ; le run reste');

select * from finish();
rollback;
