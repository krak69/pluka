-- PLUKA — Race Intelligence dans le Brief organisateur (RI16)
-- Référence : migration 0134 ; RACE_INTELLIGENCE §117, §118, §185, RI35 ;
-- 03_PRIVACY_RLS §71, §77, §123 ; ACCEPTANCE AC-BRIEF-01, 03, 04, 08.
--
-- Le snapshot porte les conclusions de la dernière analyse d'une épreuve
-- pilote, masquées comme l'Analyse ; un run terminé régénère le Brief ; le
-- lien partagé relit le snapshot sans rien exécuter.

begin;

create extension if not exists pgtap;

select plan(16);

\ir _personas.psql

update public.races set start_datetime = now() + interval '7 days'
where edition_id = 'aaaaaaaa-0000-4000-8000-000000000012';

insert into public.race_waypoints
  (id, race_id, name, waypoint_type, distance_km, sort_order, assistance_allowed) values
  ('aaaaaaaa-0000-4000-8000-0000000000b1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Refuge', 'cutoff', 60, 3, false);
insert into public.race_start_waves (id, race_id, name, start_datetime, sort_order) values
  ('aaaaaaaa-0000-4000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Vague élite', now() + interval '7 days', 1),
  ('aaaaaaaa-0000-4000-8000-0000000000a2', 'aaaaaaaa-0000-4000-8000-000000000013',
   'Vague 2', now() + interval '7 days 30 minutes', 2);
insert into public.race_cutoffs (id, race_id, race_waypoint_id, cutoff_datetime) values
  ('aaaaaaaa-0000-4000-8000-0000000000c1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'aaaaaaaa-0000-4000-8000-000000000022', now() + interval '7 days 8 hours'),
  ('aaaaaaaa-0000-4000-8000-0000000000c2', 'aaaaaaaa-0000-4000-8000-000000000013',
   'aaaaaaaa-0000-4000-8000-0000000000b1', now() + interval '7 days 12 hours');

-- ------------------------------------------------------------
-- Hors pilote, ou sans analyse : rien
-- ------------------------------------------------------------

select is(
  private.organizer_brief_content('aaaaaaaa-0000-4000-8000-000000000012') -> 'races' -> 0 -> 'intelligence',
  'null'::jsonb,
  'RI-B-01 — hors pilote, le Brief ne porte aucune analyse');

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select public.admin_set_race_intelligence_pilot('aaaaaaaa-0000-4000-8000-000000000001', true);
reset role;

select is(
  private.organizer_brief_content('aaaaaaaa-0000-4000-8000-000000000012') -> 'races' -> 0 -> 'intelligence',
  'null'::jsonb,
  'RI-B-02 — pilote sans analyse terminée : rien d''annoncé');

-- ------------------------------------------------------------
-- Un run : une vague de 4 et une barrière de 6 que la base a refusé de
-- garder (participant_count >= 10), mais que des observations nomment encore
-- ------------------------------------------------------------

\set run '{"status": "ok", "metadata": {"mode": "beta", "inputHash": "hash-b1", "algorithmVersion": "race-intelligence-v1-beta.2", "configVersion": "ri-config-beta.2", "calibrationVersion": null}, "coverage": {"participantCount": 120, "usableSignalCount": 60, "planCount": 40, "genericCount": 60, "coveragePct": 50, "coverageLabel": "good", "primaryProvider": "itra"}, "readiness": {"peloton": true, "flows": true, "cutoffs": true, "weatherExposure": true}, "inputSnapshot": {"performanceProviderCounts": {"itra": 60, "utmb": 0}, "primaryProvider": "itra", "bucketMinutes": 30}, "peloton": {"basis": "itra", "usableCount": 60, "coveragePct": 50, "dispersionLabel": "medium"}, "observations": [{"code": "cutoff_high", "attention": "verify", "entityType": "cutoff", "entityId": "aaaaaaaa-0000-4000-8000-0000000000c1", "metrics": {"lowMarginPct": 31}}, {"code": "cutoff_watch", "attention": "verify", "entityType": "cutoff", "entityId": "aaaaaaaa-0000-4000-8000-0000000000c2", "metrics": {"lowMarginPct": 50}}, {"code": "wave_dispersion_high", "attention": "know", "entityType": "wave", "entityId": "aaaaaaaa-0000-4000-8000-0000000000a1", "metrics": {"participantCount": 4}}, {"code": "waypoint_peak", "attention": "know", "entityType": "waypoint", "entityId": "aaaaaaaa-0000-4000-8000-000000000022", "metrics": {"peakStart": "2027-06-12T18:00:00Z", "peakEnd": "2027-06-12T18:30:00Z", "peakLower": 20, "peakUpper": 30}}, {"code": "weather_exposure", "attention": "know", "entityType": "weather", "entityId": "aaaaaaaa-0000-4000-8000-000000000022", "metrics": {"startDatetime": "2027-06-12T19:20:00Z"}}], "issues": [], "waveSummaries": [{"startWaveId": "aaaaaaaa-0000-4000-8000-0000000000a2", "participantCount": 116, "coveragePct": 50, "dispersionLabel": "medium", "basis": "itra", "usableCount": 58}], "waypointFlows": [{"raceWaypointId": "aaaaaaaa-0000-4000-8000-000000000022", "bucketMinutes": 30, "modeledCount": 120, "coveragePct": 50, "summary": {"firstFlowAt": "2027-06-12T16:30:00Z", "coreStartAt": "2027-06-12T17:30:00Z", "coreEndAt": "2027-06-12T19:00:00Z", "mainEndAt": "2027-06-12T20:00:00Z", "peakStart": "2027-06-12T18:00:00Z", "peakEnd": "2027-06-12T18:30:00Z", "peakExpectedCount": 25, "peakLower": 20, "peakUpper": 30}, "buckets": [{"start": "2027-06-12T18:00:00Z", "expectedCount": 25, "lowerEstimate": 20, "upperEstimate": 30, "waveBreakdown": {}}]}], "cutoffSummaries": [{"raceCutoffId": "aaaaaaaa-0000-4000-8000-0000000000c1", "sensitivity": "high", "participantCount": 120, "marginBuckets": {"comfortable": {"expectedCount": 60, "expectedPct": 50}, "watch": {"expectedCount": 23, "expectedPct": 19}, "critical": {"expectedCount": 25, "expectedPct": 21}, "beyond": {"expectedCount": 12, "expectedPct": 10}}, "waveBreakdown": {}}], "weatherExposures": [{"raceWaypointId": "aaaaaaaa-0000-4000-8000-000000000022", "conditionType": "night", "startDatetime": "2027-06-12T19:20:00Z", "endDatetime": "2027-06-13T03:50:00Z", "expectedExposedCount": 81.4, "lowerExposedCount": 74, "upperExposedCount": 89, "expectedExposedPct": 67.83, "modeledParticipantCount": 120, "coveragePct": 50, "waveBreakdown": {"aaaaaaaa-0000-4000-8000-0000000000a1": {"participantCount": 4, "expectedExposedPct": 25}}, "summary": {"temperatureMinC": 3, "temperatureMaxC": 6, "apparentTemperatureMinC": -1, "windMaxKmh": 25, "gustMaxKmh": 40, "precipitationMm": 0.4, "precipitationProbabilityMaxPct": 30, "hours": 9}, "provider": "open-meteo", "providerUpdatedAt": "2027-06-05T06:00:00Z"}], "startedAt": "2027-06-05T08:00:00Z"}'

set local role service_role;
select public.worker_record_race_intelligence_run(
  'aaaaaaaa-0000-4000-8000-000000000013', :'run'::jsonb,
  '[]'::jsonb);
reset role;

-- La contrainte différée s'exécute à l'engagement ; on la force ici, la
-- transaction du test n'étant jamais engagée.
set constraints all immediate;

select ok(
  (select (b.content -> 'races' -> 0 -> 'intelligence' ->> 'coveragePct')::numeric
   from public.organizer_briefs b
   where b.edition_id = 'aaaaaaaa-0000-4000-8000-000000000012' and b.race_id is null) = 50,
  'RI-B-03 — §185 : le run terminé a régénéré le Brief de son édition');

create temp table ri_brief on commit drop as
select private.organizer_brief_content('aaaaaaaa-0000-4000-8000-000000000012') -> 'races' -> 0 -> 'intelligence' as i;

select is(
  (select i -> 'peloton' ->> 'dispersionLabel' from ri_brief),
  'medium',
  'RI-B-04 — la synthèse du peloton');
select is(
  (select i -> 'flows' -> 0 ->> 'name' from ri_brief),
  'Col du Test',
  'RI-B-05 — le flux nommé par son point');
select ok(
  (select not (i -> 'flows' -> 0 ? 'buckets') and i -> 'flows' -> 0 -> 'summary' ? 'peakStart' from ri_brief),
  'RI-B-06 — la vue synthétique, jamais les tranches');
select is(
  (select jsonb_agg(w ->> 'name') from ri_brief, jsonb_array_elements(i -> 'waves') w),
  '["Vague 2"]'::jsonb,
  'RI-B-07 — RI29 : seules les vagues gardées, la vague de 4 n''apparaît pas');
select is(
  (select jsonb_agg(c ->> 'waypointName') from ri_brief, jsonb_array_elements(i -> 'cutoffs') c),
  '["Col du Test"]'::jsonb,
  'RI-B-08 — seule la barrière gardée');
select is(
  (select jsonb_agg(o ->> 'code') from ri_brief, jsonb_array_elements(i -> 'observations') o),
  '["cutoff_high", "waypoint_peak", "weather_exposure"]'::jsonb,
  'RI-B-09 — une observation sur une entité masquée ne passe pas ; l''ordre du moteur est gardé');
select is(
  (select i -> 'weather' -> 0 -> 'summary' ->> 'gustMaxKmh' from ri_brief),
  '40',
  'RI-B-10 — RI15 : la nuit et les faits de sa prévision');
select ok(
  (select not (i -> 'weather' -> 0 ? 'waveBreakdown') from ri_brief),
  'RI-B-11 — pas de décomposition par vague de l''exposition dans le Brief');
select ok(
  (select i::text not like '%aaaaaaaa-0000-4000-8000-000000000031%'
          and i::text not like '%11111111-1111-4111-8111-111111111111%' from ri_brief),
  'RI-B-12 — AC-BRIEF-03 : aucun participant, aucun coureur');

-- ------------------------------------------------------------
-- Lecture : l'organisation, le lien partagé
-- ------------------------------------------------------------

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select is(
  public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') #>> '{content,races,0,intelligence,flows,0,name}',
  'Col du Test',
  'RI-B-13 — un viewer de l''organisation lit l''analyse dans le Brief');
reset role;

select pg_temp.act_as('44444444-4444-4444-8444-444444444444');
select public.create_organizer_brief_share('aaaaaaaa-0000-4000-8000-000000000012', repeat('b', 64));
reset role;

set local role anon;
select is(
  public.organizer_brief_by_token(repeat('b', 64)) #>> '{content,races,0,intelligence,cutoffs,0,sensitivity}',
  'high',
  'RI-B-14 — §118 : le lien partagé relit le snapshot');
select throws_ok(
  $$ select private.organizer_brief_intelligence('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'RI-B-15 — anon n''exécute pas le calcul du Brief');
reset role;

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null,
  'RI-B-16 — Org B ne lit pas le Brief d''Org A');
reset role;

select * from finish();
rollback;
