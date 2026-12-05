-- PLUKA — Race Intelligence RI17 : backtests pilote
-- Référence : migration 0137 ; RACE_INTELLIGENCE §120 à §123, §195.5 ;
-- 03_PRIVACY_RLS §78.
--
-- Seule l'équipe PLUKA lit la prévision avant départ et enregistre un
-- rapport ; la prévision comparée est la dernière terminée avant le départ ;
-- les droits d'usage sont confirmés ; tout est journalisé ; la table reste
-- fermée.

begin;

create extension if not exists pgtap;

select plan(13);

\ir _personas.psql

update public.races set start_datetime = now() + interval '7 days'
where id = 'aaaaaaaa-0000-4000-8000-000000000013';
insert into public.race_cutoffs (id, race_id, race_waypoint_id, cutoff_datetime, basis) values
  ('aaaaaaaa-0000-4000-8000-0000000000c1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'aaaaaaaa-0000-4000-8000-000000000022', '2027-06-12T20:00:00Z', 'arrival');

-- ------------------------------------------------------------
-- Avant toute analyse : rien à comparer
-- ------------------------------------------------------------

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select ok(
  public.admin_race_intelligence_backtest_input('aaaaaaaa-0000-4000-8000-000000000013') -> 'run' = 'null'::jsonb,
  'RI-BT-01 — sans analyse terminée avant le départ, aucune prévision à comparer');
reset role;

\set run '{"status": "ok", "metadata": {"mode": "beta", "inputHash": "hash-bt1", "algorithmVersion": "race-intelligence-v1-beta.3", "configVersion": "ri-config-beta.3", "calibrationVersion": null}, "coverage": {"participantCount": 120, "usableSignalCount": 60, "planCount": 40, "genericCount": 60, "coveragePct": 50, "coverageLabel": "good", "primaryProvider": null}, "readiness": {"peloton": false, "flows": true, "cutoffs": true, "weatherExposure": false}, "inputSnapshot": {"performanceProviderCounts": {"itra": 0, "utmb": 0}, "primaryProvider": null, "bucketMinutes": 30}, "peloton": null, "observations": [], "issues": [], "waveSummaries": [], "waypointFlows": [{"raceWaypointId": "aaaaaaaa-0000-4000-8000-000000000022", "bucketMinutes": 30, "modeledCount": 120, "coveragePct": 50, "buckets": [{"start": "2027-06-12T18:00:00Z", "expectedCount": 40, "lowerEstimate": 30, "upperEstimate": 50, "waveBreakdown": {}}, {"start": "2027-06-12T18:30:00Z", "expectedCount": 80, "lowerEstimate": 70, "upperEstimate": 90, "waveBreakdown": {}}]}], "cutoffSummaries": [{"raceCutoffId": "aaaaaaaa-0000-4000-8000-0000000000c1", "sensitivity": "normal", "participantCount": 120, "marginBuckets": {"comfortable": {"expectedCount": 108, "expectedPct": 90}, "watch": {"expectedCount": 12, "expectedPct": 10}, "critical": {"expectedCount": 0, "expectedPct": 0}, "beyond": {"expectedCount": 0, "expectedPct": 0}}, "waveBreakdown": {}}], "startedAt": "2027-06-05T08:00:00Z"}'

set local role service_role;
select public.worker_record_race_intelligence_run(
  'aaaaaaaa-0000-4000-8000-000000000013', :'run'::jsonb, '[]'::jsonb);
reset role;

create temp table bt_run on commit drop as
select id from public.race_intelligence_runs where input_hash = 'hash-bt1';
grant select on bt_run to authenticated;

-- ------------------------------------------------------------
-- La prévision avant départ, pour l'équipe PLUKA seulement
-- ------------------------------------------------------------

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
create temp table bt_input on commit drop as
select public.admin_race_intelligence_backtest_input('aaaaaaaa-0000-4000-8000-000000000013') as i;
reset role;

select is(
  (select i -> 'run' ->> 'id' from bt_input),
  (select id::text from bt_run),
  'RI-BT-02 — la prévision comparée est la dernière analyse terminée avant le départ');
select is(
  (select i -> 'run' -> 'flows' -> 0 -> 'buckets' -> 1 ->> 'upperEstimate' from bt_input),
  '90',
  'RI-BT-03 — ses tranches de flux, bornes comprises');
select is(
  (select i -> 'run' -> 'cutoffs' -> 0 -> 'forecastPct' ->> 'watch' from bt_input),
  '10',
  'RI-BT-04 — ses marges prévues aux barrières, avec l''heure de la barrière');

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select throws_ok(
  $$ select public.admin_race_intelligence_backtest_input('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'RI-BT-05 — un membre de l''organisation ne lit pas la prévision de backtest');
select throws_ok(
  $$ select public.admin_race_intelligence_backtests('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'RI-BT-06 — ni les rapports');
reset role;

-- ------------------------------------------------------------
-- Enregistrer un rapport
-- ------------------------------------------------------------

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select throws_ok(
  $$ select public.admin_record_race_intelligence_backtest(
       'aaaaaaaa-0000-4000-8000-000000000013', gen_random_uuid(), 'Résultats officiels', true, 120,
       '{"version": "ri-backtest-v1"}'::jsonb) $$,
  '55000', null,
  'RI-BT-07 — une autre prévision que celle d''avant départ est refusée');
select throws_ok(
  $$ select public.admin_record_race_intelligence_backtest(
       'aaaaaaaa-0000-4000-8000-000000000013', (select id from bt_run), 'Résultats officiels', false, 120,
       '{"version": "ri-backtest-v1"}'::jsonb) $$,
  '22023', null,
  'RI-BT-08 — sans droits d''usage confirmés, rien n''est enregistré (§121)');

create temp table bt_id on commit drop as
select public.admin_record_race_intelligence_backtest(
  'aaaaaaaa-0000-4000-8000-000000000013', (select id from bt_run), 'Résultats officiels', true, 120,
  '{"version": "ri-backtest-v1", "summary": {"waypointCount": 1}}'::jsonb) as id;
reset role;

select ok(
  exists (select 1 from private.audit_logs
          where action = 'race_intelligence.backtest_record'
            and entity_id = 'aaaaaaaa-0000-4000-8000-000000000013'),
  'RI-BT-09 — l''enregistrement est journalisé');

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select is(
  jsonb_array_length(public.admin_race_intelligence_backtests('aaaaaaaa-0000-4000-8000-000000000013')),
  1,
  'RI-BT-10 — l''équipe PLUKA relit le rapport');
select throws_ok(
  $$ select id from private.race_intelligence_backtests $$,
  '42501', null,
  'RI-BT-11 — la table reste fermée, même à un pluka_admin : la RPC seulement');
select lives_ok(
  $$ select public.admin_delete_race_intelligence_backtest((select id from bt_id)) $$,
  'RI-BT-12 — un rapport se retire');
reset role;

-- ------------------------------------------------------------
-- Une analyse terminée après le départ n'est pas une prévision
-- ------------------------------------------------------------

update public.races set start_datetime = now() - interval '1 hour'
where id = 'aaaaaaaa-0000-4000-8000-000000000013';
select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select ok(
  public.admin_race_intelligence_backtest_input('aaaaaaaa-0000-4000-8000-000000000013') -> 'run' = 'null'::jsonb,
  'RI-BT-13 — une analyse terminée après le départ ne sert pas de prévision');
reset role;

select * from finish();
rollback;
