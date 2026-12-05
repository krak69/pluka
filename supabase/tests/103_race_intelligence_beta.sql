-- PLUKA — Race Intelligence bêta
-- Référence : migration 0132 ; RACE_INTELLIGENCE §93, §143, §185 à §190 ;
-- 03_PRIVACY_RLS §68 à §74 ; décisions du 2026-12-05.
--
-- Pilotes activés par l'équipe PLUKA ; recalcul demandé par les données,
-- groupé par tranche de 10 minutes ; run idempotent sur le hash d'entrée ;
-- lecture organisateur par une seule RPC, déjà masquée.

begin;

create extension if not exists pgtap;

select plan(26);

\ir _personas.psql

-- La course d'Org A part dans 30 jours : elle entre dans le périmètre.
update public.races set start_datetime = now() + interval '30 days'
where id = 'aaaaaaaa-0000-4000-8000-000000000013';
-- Les demandes de la fixture ne comptent pas.
delete from private.outbox_events where event_type = 'race-intelligence.compute';

-- ------------------------------------------------------------
-- Pilote : l'équipe PLUKA seulement
-- ------------------------------------------------------------

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.admin_set_race_intelligence_pilot('aaaaaaaa-0000-4000-8000-000000000001', true) $$,
  '42501', null,
  'RI-SQL-01 — le owner d''une organisation ne s''active pas pilote lui-même');
select is(
  public.race_intelligence_pilot('aaaaaaaa-0000-4000-8000-000000000001'),
  null,
  'RI-SQL-02 — une organisation non pilote : rien');
select is(
  public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') ->> 'state',
  'not_pilot',
  'RI-SQL-03 — hors pilote, l''Analyse le dit sans valeur');

reset role;
-- Aucune demande tant que l'organisation n'est pas pilote.
update public.participant_races set status = 'active'
where id = 'aaaaaaaa-0000-4000-8000-000000000031';
select is(
  (select count(*) from private.outbox_events where event_type = 'race-intelligence.compute'),
  0::bigint,
  'RI-SQL-04 — hors pilote, une modification ne demande aucun calcul');

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select lives_ok(
  $$ select public.admin_set_race_intelligence_pilot('aaaaaaaa-0000-4000-8000-000000000001', true) $$,
  'RI-SQL-05 — un admin PLUKA active le pilote');
select lives_ok(
  $$ select public.admin_set_race_intelligence_pilot('aaaaaaaa-0000-4000-8000-000000000001', true) $$,
  'RI-SQL-06 — l''activer deux fois ne fait rien de plus');
select throws_ok(
  $$ select public.admin_set_race_intelligence_pilot('aaaaaaaa-0000-4000-8000-0000000000ff', true) $$,
  'P0002', null,
  'RI-SQL-07 — une organisation inconnue est refusée');

reset role;
select is(
  (select count(*) from private.audit_logs where action = 'race_intelligence.pilot_enable'
     and entity_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  1::bigint,
  'RI-SQL-08 — l''activation est journalisée une fois');
select is(
  (select count(*) from private.outbox_events
    where event_type = 'race-intelligence.compute'
      and aggregate_id = 'aaaaaaaa-0000-4000-8000-000000000013'),
  1::bigint,
  'RI-SQL-09 — l''activation demande le calcul des courses à venir');
select is(
  (select count(*) from private.outbox_events
    where event_type = 'race-intelligence.compute'
      and aggregate_id = 'bbbbbbbb-0000-4000-8000-000000000013'),
  0::bigint,
  'RI-SQL-10 — rien pour la course d''une autre organisation');

-- ------------------------------------------------------------
-- Debounce (§93) : une demande par course et par tranche
-- ------------------------------------------------------------

update public.participant_races set personal_start_datetime = now() + interval '30 days'
where id = 'aaaaaaaa-0000-4000-8000-000000000031';
insert into public.participant_races (race_id, invite_email, status, registration_source) values
  ('aaaaaaaa-0000-4000-8000-000000000013', 'ri-importe@example.com', 'active', 'organizer_import');
update public.race_waypoints set name = 'Col du Test bis'
where id = 'aaaaaaaa-0000-4000-8000-000000000022';

select is(
  (select count(*) from private.outbox_events
    where event_type = 'race-intelligence.compute'
      and aggregate_id = 'aaaaaaaa-0000-4000-8000-000000000013'),
  1::bigint,
  'RI-SQL-11 — plusieurs modifications dans la tranche : une seule demande');
select ok(
  (select available_at > now() and available_at <= now() + interval '10 minutes'
     and payload ->> 'requestedMode' = 'beta'
   from private.outbox_events
   where event_type = 'race-intelligence.compute'
     and aggregate_id = 'aaaaaaaa-0000-4000-8000-000000000013'),
  'RI-SQL-12 — disponible à la fin de la tranche, en mode bêta');

-- Une course passée depuis plus d'un jour ne se recalcule plus.
update public.races set start_datetime = now() - interval '3 days'
where id = 'aaaaaaaa-0000-4000-8000-000000000014';
delete from private.outbox_events
where event_type = 'race-intelligence.compute' and aggregate_id = 'aaaaaaaa-0000-4000-8000-000000000014';
update public.race_waypoints set name = 'Départ privé bis'
where id = 'aaaaaaaa-0000-4000-8000-000000000023';
select is(
  (select count(*) from private.outbox_events
    where event_type = 'race-intelligence.compute'
      and aggregate_id = 'aaaaaaaa-0000-4000-8000-000000000014'),
  0::bigint,
  'RI-SQL-13 — course passée : pas de recalcul');

-- ------------------------------------------------------------
-- Worker : service_role seulement, run idempotent
-- ------------------------------------------------------------

select ok(
  not has_function_privilege('authenticated', 'public.worker_race_intelligence_input(uuid)', 'execute')
  and not has_function_privilege('authenticated',
    'public.worker_record_race_intelligence_run(uuid, jsonb, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.worker_race_intelligence_input(uuid)', 'execute'),
  'RI-SQL-14 — les fonctions du worker sont réservées à service_role');

set local role service_role;
select ok(
  (public.worker_race_intelligence_input('aaaaaaaa-0000-4000-8000-000000000013') ->> 'pilot')::boolean,
  'RI-SQL-15 — le snapshot dit que la course est pilote');
select is(
  jsonb_array_length(public.worker_race_intelligence_input('aaaaaaaa-0000-4000-8000-000000000013') -> 'participants'),
  2,
  'RI-SQL-16 — le snapshot porte les participations, rejointes ou importées');

\set run '{"status": "ok", "metadata": {"mode": "beta", "inputHash": "hash-1", "algorithmVersion": "race-intelligence-v1-beta.1", "configVersion": "ri-config-beta.1", "calibrationVersion": null}, "coverage": {"participantCount": 12, "usableSignalCount": 4, "planCount": 2, "genericCount": 6, "coveragePct": 50, "coverageLabel": "good", "primaryProvider": null}, "readiness": {"peloton": false, "flows": true, "cutoffs": false, "weatherExposure": false}, "inputSnapshot": {"performanceProviderCounts": {"itra": 0, "utmb": 0}, "primaryProvider": null, "bucketMinutes": 30}, "peloton": null, "observations": [], "issues": [], "waveSummaries": [], "waypointFlows": [{"raceWaypointId": "aaaaaaaa-0000-4000-8000-000000000022", "modeledCount": 12, "coveragePct": 50, "bucketMinutes": 30, "buckets": [{"start": "2027-06-12T09:00:00Z", "expectedCount": 5, "lowerEstimate": 3, "upperEstimate": 7}, {"start": "2027-06-12T09:30:00Z", "expectedCount": 7, "lowerEstimate": 5, "upperEstimate": 9}]}], "cutoffSummaries": [], "startedAt": "2027-05-01T08:00:00Z"}'
\set members '[{"participantRaceId": "aaaaaaaa-0000-4000-8000-000000000031", "signalType": "generic", "racePlanId": null, "performanceSignalId": null}]'

select is(
  (public.worker_record_race_intelligence_run('aaaaaaaa-0000-4000-8000-000000000013', :'run'::jsonb, :'members'::jsonb) ->> 'created')::boolean,
  true,
  'RI-SQL-17 — un run se crée');
select is(
  (public.worker_record_race_intelligence_run('aaaaaaaa-0000-4000-8000-000000000013', :'run'::jsonb, :'members'::jsonb) ->> 'created')::boolean,
  false,
  'RI-SQL-18 — RI38 : le même snapshot ne crée pas de second run');
reset role;
select is(
  (select count(*) from public.race_intelligence_runs
    where race_id = 'aaaaaaaa-0000-4000-8000-000000000013' and input_hash = 'hash-1'),
  1::bigint,
  'RI-SQL-19 — un seul run en base');
select is(
  (select count(*) from private.race_intelligence_run_members m
    join public.race_intelligence_runs r on r.id = m.run_id where r.input_hash = 'hash-1'),
  1::bigint,
  'RI-SQL-20 — les membres du run vivent dans private');

-- ------------------------------------------------------------
-- Lecture organisateur : la RPC, jamais la table
-- ------------------------------------------------------------

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select is(
  public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') ->> 'state',
  'ready',
  'RI-SQL-21 — un viewer de l''organisation pilote lit l''analyse');
select is(
  jsonb_array_length(public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013')
    -> 'flows' -> 0 -> 'buckets'),
  2,
  'RI-SQL-22 — les flux du point, nommés et ordonnés');
select ok(
  public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013')::text
    not like '%aaaaaaaa-0000-4000-8000-000000000031%',
  'RI-SQL-23 — aucun identifiant de participation dans le payload');
select throws_ok(
  $$ select id from private.race_intelligence_run_members $$,
  '42501', null,
  'RI-SQL-24 — les membres du run restent inaccessibles à l''organisation');

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'RI-SQL-25 — Org B ne lit pas l''analyse d''Org A');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.organizer_race_intelligence('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'RI-SQL-26 — un coureur ne lit pas l''analyse de sa course');

reset role;

select * from finish();
rollback;
