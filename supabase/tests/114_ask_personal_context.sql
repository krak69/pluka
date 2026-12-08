-- PLUKA — Demander à PLUKA, tranche 2 : le contexte personnel premium
-- Référence : migration 0144 ; 04_ENTITLEMENTS §84 ; 03_PRIVACY_RLS §63, §124 ;
-- ACCEPTANCE AC-ASK-04, AC-ASK-05 ; décisions du 2026-12-08.
--
-- Le worker lit le Plan, la nutrition, les sacs, l'assistance (sans identité)
-- et la prévision de la seule participation qui pose la question ; une citation
-- personnelle n'est gardée que si elle désigne cette participation ; personne
-- d'autre que le coureur — pas même l'organisation — ne la lit.

begin;

create extension if not exists pgtap;

select plan(13);

\ir _personas.psql

-- Runner B, sur la même course, avec son propre Plan et sa propre prévision.
insert into public.participant_races (id, race_id, user_id) values
  ('bbbbbbbb-0000-4000-8000-000000000031', 'aaaaaaaa-0000-4000-8000-000000000013',
   '22222222-2222-4222-8222-222222222222');
insert into public.race_plans
  (id, participant_race_id, version, engine_version,
   initial_target_duration_seconds, target_duration_seconds)
values
  ('bbbbbbbb-0000-4000-8000-000000000041', 'bbbbbbbb-0000-4000-8000-000000000031',
   1, 'plan-1.0.0', 36000, 36000);
insert into public.weather_forecast_runs (id, scope, race_plan_id, provider, timezone) values
  ('bbbbbbbb-0000-4000-8000-000000000111', 'race_plan', 'bbbbbbbb-0000-4000-8000-000000000041',
   'provider-de-test', 'Europe/Paris');

-- Une consigne libre qui nomme l'assistante : elle ne doit jamais sortir.
update public.assistance_assignments
set instructions = 'Camille apporte la veste', access_notes = 'Appeler Camille au 06'
where id = 'aaaaaaaa-0000-4000-8000-000000000062';

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
create temp table asked on commit drop as
select public.ask_pluka('aaaaaaaa-0000-4000-8000-000000000031', null,
  'À quelle heure je passe au col ?') as r;
reset role;
grant select on asked to authenticated, service_role;

-- ------------------------------------------------------------
-- Le contexte, pour le worker
-- ------------------------------------------------------------

set local role service_role;
create temp table ctx on commit drop as
select public.worker_ask_personal_context((select (r ->> 'messageId')::uuid from asked)) as c;
reset role;
grant select on ctx to authenticated, service_role;

select is(
  (select c -> 'plan' ->> 'racePlanId' from ctx),
  'aaaaaaaa-0000-4000-8000-000000000041',
  'AP-01 — le Plan actif de la participation qui pose la question');
select is(
  (select c ->> 'userId' from ctx),
  '11111111-1111-4111-8111-111111111111',
  'AP-02 — et son propriétaire, pour que le worker résolve ses droits');
select ok(
  (select c::text like '%Chaussettes de rechange%' and c::text like '%Col du Test%' from ctx),
  'AP-03 — ses sacs et sa nutrition y sont');
select ok(
  (select c::text not like '%Camille%' and c::text not like '%Dominique%'
          and c::text not like '%+33600000000%' from ctx),
  'AP-04 — ni l''assistante, ni sa consigne libre, ni le contact d''urgence');
select is(
  (select c -> 'conditions' ->> 'weatherRunId' from ctx),
  'aaaaaaaa-0000-4000-8000-000000000111',
  'AP-05 — la prévision active de son Plan, jamais celle d''un autre');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  format($$ select public.worker_ask_personal_context(%L) $$, (select r ->> 'messageId' from asked)),
  '42501', null,
  'AP-06 — un coureur n''appelle pas la fonction du worker');
reset role;

-- ------------------------------------------------------------
-- La réponse et ses citations personnelles
-- ------------------------------------------------------------

set local role service_role;
select public.worker_record_ask_answer(
  (select (r ->> 'messageId')::uuid from asked), 'answered',
  'Tu passes au col vers 5 h de course.',
  '[{"personal": "plan", "racePlanId": "aaaaaaaa-0000-4000-8000-000000000041"},
    {"personal": "plan", "racePlanId": "bbbbbbbb-0000-4000-8000-000000000041"},
    {"personal": "conditions", "racePlanId": "aaaaaaaa-0000-4000-8000-000000000111",
     "weatherRunId": "aaaaaaaa-0000-4000-8000-000000000111"},
    {"personal": "conditions", "racePlanId": "aaaaaaaa-0000-4000-8000-000000000041",
     "weatherRunId": "bbbbbbbb-0000-4000-8000-000000000111"},
    {"personal": "conditions", "racePlanId": "aaaaaaaa-0000-4000-8000-000000000041",
     "weatherRunId": "aaaaaaaa-0000-4000-8000-000000000111"},
    {"personal": "inventee", "racePlanId": "aaaaaaaa-0000-4000-8000-000000000041"}]'::jsonb,
  'modele-test', 'ask-course-1.3.0', 300, 20, 'cutoff');
reset role;

select is(
  (select string_agg(a.personal_source || ':' || a.race_plan_id || ':' || coalesce(a.weather_run_id::text, '-'),
                     ',' order by a.citation_order)
   from public.pluka_answer_sources a
   join public.pluka_messages m on m.id = a.message_id
   where m.reply_to_message_id = (select (r ->> 'messageId')::uuid from asked)),
  'plan:aaaaaaaa-0000-4000-8000-000000000041:-,conditions:aaaaaaaa-0000-4000-8000-000000000041:aaaaaaaa-0000-4000-8000-000000000111',
  'AP-07 — seules les citations de sa participation et de sa prévision sont gardées (AC-ASK-05)');
select is(
  (select m.answer_status || '|' || coalesce(m.theme::text, 'null') from public.pluka_messages m
   where m.id = (select (r ->> 'messageId')::uuid from asked)),
  'answered|null',
  'AP-08 — une réponse tirée des seules données du coureur n''a pas de thème');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select is(
  (select jsonb_path_query_array(
     public.ask_pluka_conversation('aaaaaaaa-0000-4000-8000-000000000031',
       (select (r ->> 'conversationId')::uuid from asked)),
     '$.messages[*].citations[*].personalSource')),
  '["plan", "conditions"]'::jsonb,
  'AP-09 — le coureur retrouve ses citations personnelles');
select is(
  (select jsonb_path_query_first(
     public.ask_pluka_conversation('aaaaaaaa-0000-4000-8000-000000000031',
       (select (r ->> 'conversationId')::uuid from asked)),
     '$.messages[*].citations[0].planVersion')),
  '1'::jsonb,
  'AP-10 — avec la version du Plan cité');
reset role;

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');
select is_empty(
  $$ select 1 from public.pluka_answer_sources where personal_source is not null $$,
  'AP-11 — un autre coureur ne lit pas ces citations');
reset role;

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select is_empty(
  $$ select 1 from public.pluka_answer_sources where personal_source is not null $$,
  'AP-12 — la propriétaire de l''organisation non plus (AGENTS §19)');
reset role;

select throws_ok(
  $$ insert into public.pluka_answer_sources (message_id, citation_order)
     select id, 0 from public.pluka_messages limit 1 $$,
  '23514', null,
  'AP-13 — une citation désigne toujours quelque chose');

select * from finish();
rollback;
