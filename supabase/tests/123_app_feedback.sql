-- PLUKA — Retour bêta depuis l'app
-- Référence : migration 0155 · AGENTS §91

begin;

create extension if not exists pgtap;

select plan(9);

\ir _personas.psql

select pg_temp.act_as_anon();
select throws_ok(
  $$ select public.submit_app_feedback('bug', 'Ça plante', '/') $$,
  '42501', null, 'FEEDBACK-01 — un visiteur ne peut pas envoyer de retour');
reset role;

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select is(
  public.submit_app_feedback('bug', '  Le Plan ne se charge pas  ', '/courses/abc/plan'),
  'sent', 'FEEDBACK-02 — un coureur connecté envoie un retour');
select throws_ok(
  $$ select public.submit_app_feedback('spam', 'x', '/') $$,
  '22023', null, 'FEEDBACK-03 — un type inconnu est refusé');
select throws_ok(
  $$ select public.submit_app_feedback('idea', '   ', '/') $$,
  '22023', null, 'FEEDBACK-04 — un message vide est refusé');
select throws_ok(
  $$ select count(*) from private.contact_messages $$,
  '42501', null, 'FEEDBACK-05 — le coureur ne lit pas la file');
reset role;

select is(
  (select sender_email::text from private.contact_messages where topic = 'app_feedback'),
  'runner-a@test.pluka',
  'FEEDBACK-06 — l''expéditeur est l''adresse du compte, pas une saisie');
select is(
  (select body from private.contact_messages where topic = 'app_feedback'),
  E'Type : Problème\nÉcran : /courses/abc/plan\n\nLe Plan ne se charge pas',
  'FEEDBACK-07 — le message dit le type et l''écran');
select is(
  (select count(*)::integer from private.outbox_events
   where event_type = 'email.contact_message' and created_at = now()),
  1, 'FEEDBACK-08 — l''envoi est confié au worker');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select is(
  (select array_agg(public.submit_app_feedback('idea', 'Idée ' || n, '/')) from generate_series(1, 10) n),
  array['sent', 'sent', 'sent', 'sent', 'sent', 'sent', 'sent', 'sent', 'sent', 'limited'],
  'FEEDBACK-09 — dix retours par heure et par compte');
reset role;

select * from finish();
rollback;
