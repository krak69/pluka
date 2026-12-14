-- PLUKA — Exporter la liste des participants d'une édition
-- Référence : migration 0157 · 03_PRIVACY_RLS §28, §88, §91, §92

begin;

create extension if not exists pgtap;

select plan(10);

\ir _personas.psql

update public.races set start_datetime = now() + interval '60 days'
where id = 'aaaaaaaa-0000-4000-8000-000000000013';

insert into auth.users (id, email) values
  ('eeeeeeee-1111-4111-8111-000000000001', 'sur-pluka@example.com');

insert into public.participant_races
  (id, race_id, invite_email, first_name_snapshot, last_name_snapshot, bib_number, status,
   registration_source)
values
  ('eeeeeeee-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000013',
   'invite@example.com', 'Ines', 'Arnaud', '11', 'active', 'organizer_import'),
  ('eeeeeeee-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000013',
   'jamais@example.com', 'Jade', 'Jamais', '12', 'active', 'organizer_import'),
  ('eeeeeeee-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000013',
   'retire@example.com', 'Remi', 'Retire', '13', 'archived', 'organizer_import'),
  ('eeeeeeee-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000013',
   'echec@example.com', 'Eli', 'Echec', '15', 'active', 'organizer_import');

insert into public.participant_races
  (id, race_id, invite_email, first_name_snapshot, last_name_snapshot, user_id, status,
   registration_source)
values
  ('eeeeeeee-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000013',
   'sur-pluka@example.com', 'Paul', 'Actif', 'eeeeeeee-1111-4111-8111-000000000001', 'active',
   'organizer_import');

insert into public.participant_invitations
  (participant_race_id, email, status, sent_at, expires_at, last_send_error)
values
  ('eeeeeeee-0000-4000-8000-000000000001', 'invite@example.com', 'sent', now(),
   now() + interval '60 days', null),
  ('eeeeeeee-0000-4000-8000-000000000005', 'echec@example.com', 'sent', now(),
   now() + interval '60 days', 'BOUNCE');

-- ============================================================
-- 1. Qui exporte
-- ============================================================

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select * from public.org_export_edition_participants('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'EXPORT-01 — un éditeur n''exporte pas les adresses');
reset role;

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select throws_ok(
  $$ select * from public.org_export_edition_participants('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'EXPORT-02 — un lecteur non plus');
reset role;

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select * from public.org_export_edition_participants('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'EXPORT-03 — une autre organisation n''exporte pas');
reset role;

select pg_temp.act_as_anon();
select throws_ok(
  $$ select * from public.org_export_edition_participants('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'EXPORT-04 — un visiteur anonyme non plus');
reset role;

-- ============================================================
-- 2. Ce qui sort
-- ============================================================

select pg_temp.act_as('44444444-4444-4444-8444-444444444444');
create temporary table export_rows on commit drop as
  select * from public.org_export_edition_participants('aaaaaaaa-0000-4000-8000-000000000012');
reset role;

select is(
  (select pluka_status from export_rows where bib = '11'), 'invite',
  'EXPORT-05 — un invité est dit invité');
select is(
  (select pluka_status from export_rows where last_name = 'Actif'), 'sur_pluka',
  'EXPORT-06 — un participant activé est dit sur PLUKA');
select is(
  (select array[pluka_status, email] from export_rows where bib = '12'),
  array['a_inviter', 'jamais@example.com'],
  'EXPORT-07 — jamais invité : à inviter, avec l''adresse transmise');
select is(
  (select pluka_status from export_rows where bib = '15'), 'envoi_en_echec',
  'EXPORT-08 — un envoi en échec est dit');
select is_empty(
  $$ select 1 from export_rows where last_name = 'Retire' $$,
  'EXPORT-09 — un participant retiré ne sort pas');
select is(
  (select (after_data ->> 'count')::integer from private.audit_logs
   where action = 'edition_participants.export'
     and entity_id = 'aaaaaaaa-0000-4000-8000-000000000012'
   order by id desc limit 1),
  (select count(*)::integer from export_rows),
  'EXPORT-10 — chaque export est au journal, avec son nombre de lignes et sans adresse');

select * from finish();
rollback;
