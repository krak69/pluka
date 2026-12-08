-- PLUKA — Organisation suspendue : lecture seule pour les membres
-- Référence : migration 0143 ; 03_PRIVACY_RLS §114 ; décisions du 2026-12-08.
-- Suspendue, l'organisation reste lisible par ses membres, mais aucun rôle ne
-- permet plus d'écrire ; les coureurs gardent les informations publiées.

begin;

create extension if not exists pgtap;

select plan(10);

\ir _personas.psql

update public.organizations set status = 'suspended'
where id = 'aaaaaaaa-0000-4000-8000-000000000001';

-- L'éditeur d'Org A
select pg_temp.act_as('55555555-5555-4555-8555-555555555555');

select throws_ok(
  $$ select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'transport', 'Navette à 5 h.', null) $$,
  '42501', null,
  'SUS-01 — suspendue, un éditeur ne publie plus');

select is_empty(
  $$ update public.races set name = 'Renommée' where id = 'aaaaaaaa-0000-4000-8000-000000000013' returning id $$,
  'SUS-02 — ni ne modifie une course');

select isnt_empty(
  $$ select 1 from public.organizations where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  'SUS-03 — il reste membre : son organisation lui reste visible');

select lives_ok(
  $$ select public.organizer_question_insights('aaaaaaaa-0000-4000-8000-000000000013') $$,
  'SUS-04 — et lit ce qu''un lecteur lit');

select isnt_empty(
  $$ select 1 from public.races where id = 'aaaaaaaa-0000-4000-8000-000000000013' $$,
  'SUS-05 — ses courses restent visibles');
reset role;

-- La propriétaire : plus de gestion d'équipe.
select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.org_invite_member('aaaaaaaa-0000-4000-8000-000000000001', 'nouveau@org-a.test', 'editor') $$,
  '42501', null,
  'SUS-06 — suspendue, la propriétaire n''invite plus');
reset role;

-- Le coureur garde les informations officielles (AGENTS §22).
select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select isnt_empty(
  $$ select 1 from public.race_facts f
     join public.race_fact_versions v on v.id = f.current_version_id
     where f.race_id = 'aaaaaaaa-0000-4000-8000-000000000013' and v.workflow_status = 'published' $$,
  'SUS-07 — un coureur lit toujours les informations publiées');
reset role;

-- Org B n'est pas concernée.
select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select lives_ok(
  $$ select public.org_invite_member('aaaaaaaa-0000-4000-8000-000000000002', 'nouveau@org-b.test', 'editor') $$,
  'SUS-08 — une autre organisation garde ses rôles');
reset role;

-- Réactivée : chacun retrouve son rôle, rien n'a été perdu.
update public.organizations set status = 'active'
where id = 'aaaaaaaa-0000-4000-8000-000000000001';

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select lives_ok(
  $$ select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'transport', 'Navette à 5 h.', null) $$,
  'SUS-09 — réactivée, l''éditeur publie de nouveau');
reset role;

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select lives_ok(
  $$ select public.org_invite_member('aaaaaaaa-0000-4000-8000-000000000001', 'nouveau@org-a.test', 'editor') $$,
  'SUS-10 — et la propriétaire gère de nouveau son équipe');
reset role;

select * from finish();
rollback;
