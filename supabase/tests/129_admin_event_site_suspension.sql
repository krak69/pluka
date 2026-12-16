-- PLUKA — Suspension du site de l'événement depuis l'admin
-- Référence : migration 0049 · docs/features/EVENT_SITE.md · décision produit du 2026-12-16
--
-- 1. Lever la suspension ramène le site en brouillon : il reste hors ligne.
-- 2. L'organisation peut alors le remettre en ligne elle-même.
-- 3. Support ne suspend pas, et ne lit pas le site : la policy de 0049 ne
--    s'ouvre qu'à l'admin PLUKA. L'admin ne lui montre donc pas ce panneau.

begin;

create extension if not exists pgtap;

select plan(6);

\ir _personas.psql

update public.users set platform_role = 'pluka_admin', staff_role = 'support'
where id = '99999999-9999-4999-8999-999999999999';

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select public.save_event_site('aaaaaaaa-0000-4000-8000-000000000011', null, null, null, '[]');
reset role;

select pg_temp.act_as('99999999-9999-4999-8999-999999999999');
select throws_ok(
  $$ select public.set_event_site_status('aaaaaaaa-0000-4000-8000-000000000011', 'suspended') $$,
  '42501', null, 'SITEADM-01 — support : ne suspend pas');
select is(
  (select count(*) from public.event_sites where event_id = 'aaaaaaaa-0000-4000-8000-000000000011'),
  0::bigint, 'SITEADM-02 — support : ne lit pas le site');
reset role;

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select public.set_event_site_status('aaaaaaaa-0000-4000-8000-000000000011', 'suspended');
select lives_ok(
  $$ select public.set_event_site_status('aaaaaaaa-0000-4000-8000-000000000011', 'draft') $$,
  'SITEADM-03 — admin PLUKA : lève la suspension vers le brouillon');
select is(
  (select status::text from public.event_sites where event_id = 'aaaaaaaa-0000-4000-8000-000000000011'),
  'draft', 'SITEADM-04 — la levée laisse le site en brouillon');
reset role;

select pg_temp.act_as_anon();
select is(public.event_site_public('trail-de-test'), null,
  'SITEADM-05 — après la levée, le site reste hors ligne');
reset role;

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select lives_ok(
  $$ select public.set_event_site_status('aaaaaaaa-0000-4000-8000-000000000011', 'published') $$,
  'SITEADM-06 — l''organisation remet elle-même le site en ligne');
reset role;

select * from finish();
rollback;
