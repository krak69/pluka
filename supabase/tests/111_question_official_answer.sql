-- PLUKA — Questions agrégées, tranche 2 : la réponse officielle
-- Référence : migration 0140 ; 00_PRODUCT_SPEC §34.2 ; ACCEPTANCE AC-B2B-Q-05, AC-B2B-Q-06.
--
-- Depuis une information manquante, un éditeur de l'organisation publie une
-- réponse officielle : un fait versionné, sourcé, journalisé, lu ensuite par
-- Course et par Demander à PLUKA. Données SIMULÉES.

begin;

create extension if not exists pgtap;

select plan(17);

\ir _personas.psql

-- ------------------------------------------------------------
-- Qui publie
-- ------------------------------------------------------------

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select throws_ok(
  $$ select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'transport', 'Navette à 5 h.') $$,
  '42501', null, 'QA-01 — un membre en lecture seule ne publie pas');
reset role;

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'transport', 'Navette à 5 h.') $$,
  '42501', null, 'QA-02 — une autre organisation non plus');
reset role;

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'transport', 'Navette à 5 h.') $$,
  '42501', null, 'QA-03 — ni un coureur');
reset role;

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select throws_ok(
  $$ select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'transport', 'Navette à 5 h.') $$,
  '42501', 'OFFICIAL_AUTHORIZATION_REQUIRED',
  'QA-04 — ni l''équipe PLUKA : une réponse officielle est la voix de l''organisation');
reset role;

select pg_temp.act_as_anon();
select throws_ok(
  $$ select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'transport', 'Navette à 5 h.') $$,
  '42501', null, 'QA-05 — ni un anonyme');
reset role;

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'transport', '  ') $$,
  '22023', null, 'QA-06 — une réponse vide est refusée');
select throws_ok(
  $$ select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'equipment', 'Veste.') $$,
  '22023', 'EQUIPMENT_USES_ITS_OWN_FORM', 'QA-07 — le matériel garde son formulaire');

-- ------------------------------------------------------------
-- Ce qui est publié (AC-B2B-Q-05)
-- ------------------------------------------------------------

create temp table published on commit drop as
select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'transport',
  '  Navettes depuis la gare de 4 h 30 à 5 h 15, toutes les 15 minutes.  ') as fact_id;
reset role;

select is(
  (select f.category::text || '|' || v.value_text || '|' || v.trust_level::text || '|'
          || v.workflow_status::text || '|' || v.version_number
   from published p join public.race_facts f on f.id = p.fact_id
   join public.race_fact_versions v on v.id = f.current_version_id),
  'transport|Navettes depuis la gare de 4 h 30 à 5 h 15, toutes les 15 minutes.|official|published|1',
  'QA-08 — un fait « Officielle », version 1 publiée, dans la catégorie du thème');
select ok(
  (select f.fact_key ~ '^answer/transport/[0-9a-f]{12}$' from published p join public.race_facts f on f.id = p.fact_id),
  'QA-09 — une clé à part, qui ne heurte aucune information existante');
select is(
  (select s.source_type::text from published p
   join public.race_facts f on f.id = p.fact_id
   join public.fact_sources fs on fs.fact_version_id = f.current_version_id
   join public.sources s on s.id = fs.source_id),
  'organizer_input', 'QA-10 — sourcé : saisie de l''organisation');
select is(
  (select v.validated_by_organization_id from published p
   join public.race_facts f on f.id = p.fact_id
   join public.race_fact_versions v on v.id = f.current_version_id),
  'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'QA-11 — validé par l''organisation');
select is(
  (select a.action || '|' || a.actor_user_id from published p join private.fact_publication_acts a on a.fact_id = p.fact_id),
  'publish|55555555-5555-4555-8555-555555555555', 'QA-12 — le geste est journalisé');
select is(
  (select l.after_data ->> 'origin' from published p
   join public.race_facts f on f.id = p.fact_id
   join private.audit_logs l on l.entity_id = f.current_version_id),
  'question_insight', 'QA-13 — et audité, avec son origine');
select isnt_empty(
  $$ select 1 from published p join public.race_change_events e on e.fact_id = p.fact_id $$,
  'QA-14 — le changement est signalé aux Plans, comme toute publication');

-- ------------------------------------------------------------
-- Ensuite (AC-B2B-Q-06)
-- ------------------------------------------------------------

grant select on published to authenticated, service_role;

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select is(
  (select v.value_text from published p join public.race_facts f on f.id = p.fact_id
   join public.race_fact_versions v on v.id = f.current_version_id),
  'Navettes depuis la gare de 4 h 30 à 5 h 15, toutes les 15 minutes.',
  'QA-15 — le coureur inscrit la lit dans Course');
create temp table asked on commit drop as
select public.ask_pluka('aaaaaaaa-0000-4000-8000-000000000031', null, 'Y a-t-il une navette le matin ?') as r;
reset role;
grant select on asked to service_role;

set local role service_role;
select ok(
  (select public.worker_ask_context((select (r ->> 'messageId')::uuid from asked)) -> 'facts' @>
    jsonb_build_array(jsonb_build_object('category', 'transport',
      'value', 'Navettes depuis la gare de 4 h 30 à 5 h 15, toutes les 15 minutes.'))),
  'QA-16 — Demander à PLUKA la reçoit comme preuve');
reset role;

-- La ligne « information manquante » dit qu'une réponse a suivi.
insert into auth.users (id, email)
select format('cccccccc-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid, format('qa-%s@test.pluka', g)
from generate_series(1, 10) g;
insert into public.participant_races (id, race_id, user_id)
select format('dddddddd-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       'aaaaaaaa-0000-4000-8000-000000000013',
       format('cccccccc-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid
from generate_series(1, 10) g;
insert into public.pluka_conversations (id, user_id, participant_race_id, title)
select format('eeeeeeee-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       format('cccccccc-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       format('dddddddd-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid, 'Q'
from generate_series(1, 10) g;
insert into public.pluka_messages (conversation_id, role, content, answer_status, theme, created_at)
select format('eeeeeeee-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid, 'user', 'Navette ?',
       'not_found', 'transport', now() - interval '2 days'
from generate_series(1, 10) g;

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select ok(
  (select (public.organizer_question_insights('aaaaaaaa-0000-4000-8000-000000000013') -> 'missing' -> 0
           ->> 'answerPublishedAt') is not null),
  'QA-17 — l''information manquante affiche qu''une réponse a été publiée depuis');
reset role;

select * from finish();
rollback;
