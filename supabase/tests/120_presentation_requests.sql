-- PLUKA — Demande de présentation organisateur (pluka.run/organisateurs)
-- Référence : migration 0152 · docs/01_ARCHITECTURE.md §4.1 · AGENTS §91
--
-- 1. Un visiteur dépose une demande ; il ne lit ni la file ni ne joue le worker.
-- 2. L'IP n'est gardée qu'en empreinte ; l'envoi passe par l'outbox.
-- 3. La limite de débit : par empreinte.
-- 4. Le worker seul lit la demande ; il l'efface une fois envoyée ou abandonnée.

begin;

create extension if not exists pgtap;

select plan(17);

\ir _personas.psql

-- ============================================================
-- 1. Une demande part en file
-- ============================================================

select pg_temp.act_as_anon();
select is(
  public.submit_presentation_request('203.0.113.9', 'Trail des Essais', 'Alex, responsable coureurs',
    'alex@orga.test', '12 juin 2027', '1 200', 'Trois épreuves, édition en juin.'),
  'sent', 'PRES-01 — visiteur : la demande part en file');
select throws_ok(
  $$ select count(*) from private.presentation_requests $$,
  '42501', null, 'PRES-02 — visiteur : ne lit pas la file');
select throws_ok(
  $$ select * from public.worker_claim_presentation_request(gen_random_uuid()) $$,
  '42501', null, 'PRES-03 — visiteur : ne joue pas le worker');
select throws_ok(
  $$ select public.submit_presentation_request('203.0.113.9', 'Trail', 'Alex', 'pas-une-adresse', null, null, 'Bonjour') $$,
  '23514', null, 'PRES-04 — une adresse qui n''en est pas une est refusée');
reset role;

select ok(
  (select ip_hash <> '203.0.113.9' and char_length(ip_hash) = 64
   from private.presentation_request_attempts limit 1),
  'PRES-05 — l''IP n''est gardée qu''en empreinte');
select is(
  (select count(*)::integer from private.outbox_events
   where event_type = 'email.presentation_request' and created_at = now()),
  1, 'PRES-06 — l''envoi est confié au worker par l''outbox');

-- ============================================================
-- 2. La limite de débit
-- ============================================================

select pg_temp.act_as_anon();
select is(
  array[
    public.submit_presentation_request('203.0.113.9', 'Trail', 'Alex', 'alex@orga.test', null, null, 'Deux'),
    public.submit_presentation_request('203.0.113.9', 'Trail', 'Alex', 'alex@orga.test', null, '', 'Trois'),
    public.submit_presentation_request('203.0.113.9', 'Trail', 'Alex', 'alex@orga.test', null, null, 'Quatre'),
    public.submit_presentation_request('198.51.100.4', 'Ultra', 'Sam', 'sam@orga.test', null, null, 'Autre adresse')
  ],
  array['sent', 'sent', 'limited', 'sent'],
  'PRES-07 — trois demandes par heure et par empreinte ; une autre empreinte passe');
reset role;

select is(
  (select count(*)::integer from private.presentation_requests), 4,
  'PRES-08 — une demande refusée par la limite n''entre pas en file');
select is(
  (select expected_participants from private.presentation_requests where body = 'Trois'), null,
  'PRES-09 — un nombre de participants vide reste absent');

-- ============================================================
-- 3. Le worker envoie, puis efface
-- ============================================================

select id as sam_id from private.presentation_requests where contact_name = 'Sam' \gset
select id as deux_id from private.presentation_requests where body = 'Deux' \gset

set local role service_role;
create temporary table claimed on commit drop as
  select * from public.worker_claim_presentation_request(:'sam_id');
reset role;

select is((select contact_email from claimed), 'sam@orga.test',
  'PRES-10 — le worker lit la demande et l''adresse de réponse');

set local role service_role;
select public.worker_complete_presentation_request(:'sam_id');
reset role;

select is(
  (select count(*)::integer from private.presentation_requests where contact_name = 'Sam'), 0,
  'PRES-11 — envoyée : le contenu est effacé, la trace reste');

set local role service_role;
select is(
  (select sendable from public.worker_claim_presentation_request(:'sam_id')),
  false, 'PRES-12 — une demande rejouée après envoi s''arrête');
select public.worker_fail_presentation_request(:'deux_id', 'PROVIDER_DOWN', true);
reset role;

select is(
  (select count(*)::integer from private.presentation_requests where body = 'Deux'), 0,
  'PRES-13 — abandonnée : le contenu est effacé aussi');
select is(
  (select array_agg(status order by id) from private.presentation_request_attempts),
  array['pending', 'failed', 'pending', 'sent'],
  'PRES-14 — les traces disent ce qui est parti, sans contenu');

-- ============================================================
-- 4. Date de l'édition et message facultatif (0177)
-- ============================================================

select ok(
  (select event_date = '12 juin 2027' and body = 'Trois épreuves, édition en juin.'
   from private.presentation_requests where event_name = 'Trail des Essais'),
  'PRES-15 — la date de l''édition est transmise telle quelle');

select pg_temp.act_as_anon();
select is(
  public.submit_presentation_request('192.0.2.7', 'Trail Sobre', 'Lou', 'lou@orga.test', '  ', null, '   '),
  'sent', 'PRES-16 — visiteur : une demande sans date ni message part aussi');
reset role;

select ok(
  (select event_date is null and body is null
   from private.presentation_requests where event_name = 'Trail Sobre'),
  'PRES-17 — date et message vides restent absents');

select * from finish();
rollback;
