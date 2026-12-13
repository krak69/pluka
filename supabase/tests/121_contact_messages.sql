-- PLUKA — Formulaire de contact de pluka.run/contact
-- Référence : migration 0153 · docs/05_ROUTES_FLOWS.md §12.9 · AGENTS §91
--
-- 1. Un visiteur dépose un message ; il ne lit ni la file ni ne joue le worker.
-- 2. Le sujet vient d'une liste fermée ; le nom est facultatif.
-- 3. La limite de débit : par empreinte.
-- 4. Le worker seul lit le message ; il l'efface une fois envoyé ou abandonné.

begin;

create extension if not exists pgtap;

select plan(14);

\ir _personas.psql

-- ============================================================
-- 1. Un message part en file
-- ============================================================

select pg_temp.act_as_anon();
select is(
  public.submit_contact_message('203.0.113.21', 'question', 'Alex', 'alex@coureur.test',
    'Comment marche le Race Pass ?'),
  'sent', 'CONTACT-WWW-01 — visiteur : le message part en file');
select throws_ok(
  $$ select count(*) from private.contact_messages $$,
  '42501', null, 'CONTACT-WWW-02 — visiteur : ne lit pas la file');
select throws_ok(
  $$ select * from public.worker_claim_contact_message(gen_random_uuid()) $$,
  '42501', null, 'CONTACT-WWW-03 — visiteur : ne joue pas le worker');
select throws_ok(
  $$ select public.submit_contact_message('203.0.113.21', 'achat', 'Alex', 'alex@coureur.test', 'Bonjour') $$,
  '23514', null, 'CONTACT-WWW-04 — un sujet hors liste est refusé');
select throws_ok(
  $$ select public.submit_contact_message('203.0.113.21', 'other', 'Alex', 'pas-une-adresse', 'Bonjour') $$,
  '23514', null, 'CONTACT-WWW-05 — une adresse qui n''en est pas une est refusée');
reset role;

select ok(
  (select ip_hash <> '203.0.113.21' and char_length(ip_hash) = 64
   from private.contact_message_attempts limit 1),
  'CONTACT-WWW-06 — l''IP n''est gardée qu''en empreinte');
select is(
  (select count(*)::integer from private.outbox_events
   where event_type = 'email.contact_message' and created_at = now()),
  1, 'CONTACT-WWW-07 — l''envoi est confié au worker par l''outbox');

-- ============================================================
-- 2. La limite de débit
-- ============================================================

select pg_temp.act_as_anon();
select is(
  array[
    public.submit_contact_message('203.0.113.21', 'app_issue', '', 'alex@coureur.test', 'Deux'),
    public.submit_contact_message('203.0.113.21', 'other', null, 'alex@coureur.test', 'Trois'),
    public.submit_contact_message('203.0.113.21', 'other', null, 'alex@coureur.test', 'Quatre'),
    public.submit_contact_message('203.0.113.21', 'other', null, 'alex@coureur.test', 'Cinq'),
    public.submit_contact_message('203.0.113.21', 'other', null, 'alex@coureur.test', 'Six'),
    public.submit_contact_message('198.51.100.8', 'press', 'Sam', 'sam@media.test', 'Autre adresse')
  ],
  array['sent', 'sent', 'sent', 'sent', 'limited', 'sent'],
  'CONTACT-WWW-08 — cinq messages par heure et par empreinte ; une autre empreinte passe');
reset role;

select is(
  (select count(*)::integer from private.contact_messages), 6,
  'CONTACT-WWW-09 — un message refusé par la limite n''entre pas en file');
select is(
  (select sender_name from private.contact_messages where body = 'Deux'), null,
  'CONTACT-WWW-10 — un nom vide reste absent');

-- ============================================================
-- 3. Le worker envoie, puis efface
-- ============================================================

select id as sam_id from private.contact_messages where sender_name = 'Sam' \gset
select id as deux_id from private.contact_messages where body = 'Deux' \gset

set local role service_role;
create temporary table claimed on commit drop as
  select * from public.worker_claim_contact_message(:'sam_id');
select public.worker_complete_contact_message(:'sam_id');
reset role;

select is((select topic || ' ' || sender_email from claimed), 'press sam@media.test',
  'CONTACT-WWW-11 — le worker lit le sujet et l''adresse de réponse');
select is(
  (select count(*)::integer from private.contact_messages where sender_name = 'Sam'), 0,
  'CONTACT-WWW-12 — envoyé : le contenu est effacé');

set local role service_role;
select is(
  (select sendable from public.worker_claim_contact_message(:'sam_id')),
  false, 'CONTACT-WWW-13 — un message rejoué après envoi s''arrête');
select public.worker_fail_contact_message(:'deux_id', 'PROVIDER_DOWN', true);
reset role;

select is(
  (select count(*)::integer from private.contact_messages where body = 'Deux'), 0,
  'CONTACT-WWW-14 — abandonné : le contenu est effacé aussi');

select * from finish();
rollback;
