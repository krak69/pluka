-- PLUKA — Les nuits par tronçon dans le Brief organisateur
-- Référence : migration 0136 ; RACE_INTELLIGENCE §87, §88, §195.3, §195.4 ;
-- 03_PRIVACY_RLS §71, §77.
--
-- Le snapshot du Brief porte les nuits de tronçon de la dernière analyse,
-- nommées par leurs deux points, sans vague ; une population modélisée sous
-- 10 n'y entre pas ; les nuits aux points restent à leur place.

begin;

create extension if not exists pgtap;

select plan(8);

\ir _personas.psql

update public.races set start_datetime = now() + interval '7 days'
where edition_id = 'aaaaaaaa-0000-4000-8000-000000000012';

insert into public.race_waypoints
  (id, race_id, name, waypoint_type, distance_km, sort_order, assistance_allowed) values
  ('aaaaaaaa-0000-4000-8000-0000000000b1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Refuge', 'aid_station', 60, 3, false),
  ('aaaaaaaa-0000-4000-8000-0000000000b2', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Lac', 'aid_station', 70, 4, false);
insert into public.race_segments
  (id, race_id, from_waypoint_id, to_waypoint_id, distance_km, sort_order) values
  ('aaaaaaaa-0000-4000-8000-0000000000d1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'aaaaaaaa-0000-4000-8000-000000000022', 'aaaaaaaa-0000-4000-8000-0000000000b1', 20, 90),
  ('aaaaaaaa-0000-4000-8000-0000000000d2', 'aaaaaaaa-0000-4000-8000-000000000013',
   'aaaaaaaa-0000-4000-8000-0000000000b1', 'aaaaaaaa-0000-4000-8000-0000000000b2', 10, 91);
insert into public.race_start_waves (id, race_id, name, start_datetime, sort_order) values
  ('aaaaaaaa-0000-4000-8000-0000000000a2', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Vague 2', now() + interval '7 days', 1);

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select public.admin_set_race_intelligence_pilot('aaaaaaaa-0000-4000-8000-000000000001', true);
reset role;

-- Un tronçon modélisé sur 120 participants, un autre sur 6 seulement.
\set run '{"status": "ok", "metadata": {"mode": "beta", "inputHash": "hash-bs1", "algorithmVersion": "race-intelligence-v1-beta.3", "configVersion": "ri-config-beta.3", "calibrationVersion": null}, "coverage": {"participantCount": 120, "usableSignalCount": 60, "planCount": 40, "genericCount": 60, "coveragePct": 50, "coverageLabel": "good", "primaryProvider": null}, "readiness": {"peloton": false, "flows": true, "cutoffs": false, "weatherExposure": true}, "inputSnapshot": {"performanceProviderCounts": {"itra": 0, "utmb": 0}, "primaryProvider": null, "bucketMinutes": 30}, "peloton": null, "observations": [], "issues": [], "waveSummaries": [], "waypointFlows": [], "cutoffSummaries": [], "weatherExposures": [{"raceWaypointId": "aaaaaaaa-0000-4000-8000-000000000022", "conditionType": "night", "startDatetime": "2027-06-12T19:20:00Z", "endDatetime": "2027-06-13T03:50:00Z", "expectedExposedCount": 30, "lowerExposedCount": 24, "upperExposedCount": 36, "expectedExposedPct": 25, "modeledParticipantCount": 120, "coveragePct": 50, "waveBreakdown": {}, "summary": {"temperatureMinC": 3, "temperatureMaxC": 6, "apparentTemperatureMinC": -1, "windMaxKmh": 25, "gustMaxKmh": 40, "precipitationMm": 0.4, "precipitationProbabilityMaxPct": 30, "hours": 9}, "provider": "open-meteo", "providerUpdatedAt": "2027-06-05T06:00:00Z"}], "weatherSegmentExposures": [{"raceSegmentId": "aaaaaaaa-0000-4000-8000-0000000000d1", "fromWaypointId": "aaaaaaaa-0000-4000-8000-000000000022", "toWaypointId": "aaaaaaaa-0000-4000-8000-0000000000b1", "conditionType": "night", "startDatetime": "2027-06-12T19:25:00Z", "endDatetime": "2027-06-13T03:45:00Z", "expectedExposedCount": 97.4, "lowerExposedCount": 90, "upperExposedCount": 104, "expectedExposedPct": 81.17, "modeledParticipantCount": 120, "coveragePct": 50, "waveBreakdown": {"aaaaaaaa-0000-4000-8000-0000000000a2": {"participantCount": 120, "expectedExposedPct": 81}}, "summary": {"temperatureMinC": 1, "temperatureMaxC": 6, "apparentTemperatureMinC": -3, "windMaxKmh": 30, "gustMaxKmh": 45, "precipitationMm": 0.4, "precipitationProbabilityMaxPct": 30, "hours": 9}, "provider": "open-meteo", "providerUpdatedAt": "2027-06-05T05:00:00Z"}, {"raceSegmentId": "aaaaaaaa-0000-4000-8000-0000000000d2", "fromWaypointId": "aaaaaaaa-0000-4000-8000-0000000000b1", "toWaypointId": "aaaaaaaa-0000-4000-8000-0000000000b2", "conditionType": "night", "startDatetime": "2027-06-12T19:25:00Z", "endDatetime": "2027-06-13T03:45:00Z", "expectedExposedCount": 5, "lowerExposedCount": 4, "upperExposedCount": 6, "expectedExposedPct": 83, "modeledParticipantCount": 6, "coveragePct": 50, "waveBreakdown": {}, "summary": {"temperatureMinC": 0, "temperatureMaxC": 4, "apparentTemperatureMinC": -4, "windMaxKmh": 30, "gustMaxKmh": 45, "precipitationMm": 0, "precipitationProbabilityMaxPct": 10, "hours": 9}, "provider": "open-meteo", "providerUpdatedAt": "2027-06-05T05:00:00Z"}], "startedAt": "2027-06-05T08:00:00Z"}'

set local role service_role;
select public.worker_record_race_intelligence_run(
  'aaaaaaaa-0000-4000-8000-000000000013', :'run'::jsonb, '[]'::jsonb);
reset role;

-- La contrainte différée s'exécute à l'engagement ; on la force ici.
set constraints all immediate;

create temp table ri_brief on commit drop as
select private.organizer_brief_content('aaaaaaaa-0000-4000-8000-000000000012') -> 'races' -> 0 -> 'intelligence' as i;

select is(
  (select jsonb_array_length(i -> 'weatherSegments') from ri_brief),
  1,
  'RI-BS-01 — le Brief porte le tronçon ; celui modélisé sur 6 n''y entre pas');
select is(
  (select i -> 'weatherSegments' -> 0 ->> 'fromName' || ' → ' || (i -> 'weatherSegments' -> 0 ->> 'toName') from ri_brief),
  'Col du Test → Refuge',
  'RI-BS-02 — nommé par ses deux points');
select ok(
  (select not (i -> 'weatherSegments' -> 0 ? 'waves') and not (i -> 'weatherSegments' -> 0 ? 'waveBreakdown') from ri_brief),
  'RI-BS-03 — sans détail par vague, comme les nuits aux points');
select is(
  (select (i -> 'weatherSegments' -> 0 ->> 'modeledParticipantCount')::integer from ri_brief),
  120,
  'RI-BS-04 — la plage garde son dénominateur');
select is(
  (select i -> 'weatherSegments' -> 0 -> 'summary' ->> 'gustMaxKmh' from ri_brief),
  '45',
  'RI-BS-05 — les faits réunis du tronçon');
select is(
  (select jsonb_array_length(i -> 'weather') from ri_brief),
  1,
  'RI-BS-06 — la nuit au point reste à sa place, sans le tronçon');
select ok(
  (select (b.content #> '{races,0,intelligence,weatherSegments}') is not null
   from public.organizer_briefs b
   where b.edition_id = 'aaaaaaaa-0000-4000-8000-000000000012' and b.race_id is null),
  'RI-BS-07 — le run terminé a régénéré le Brief avec ses tronçons');
select ok(
  (select position('participantRaceId' in i::text) = 0 from ri_brief),
  'RI-BS-08 — aucun identifiant de participant');

select * from finish();
rollback;
