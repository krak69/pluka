-- PLUKA — Relancer les participants invités qui n'ont pas activé PLUKA
-- Référence : migration 0156 · AGENTS §9, §32 · 03_PRIVACY_RLS §91

begin;

create extension if not exists pgtap;

select plan(14);

\ir _personas.psql

-- Les épreuves des personas sont parties : celle-ci repart dans deux mois.
update public.races set start_datetime = now() + interval '60 days'
where id = 'aaaaaaaa-0000-4000-8000-000000000013';

insert into auth.users (id, email) values
  ('dddddddd-1111-4111-8111-000000000003', 'actif@example.com');

insert into public.participant_races
  (id, race_id, invite_email, first_name_snapshot, status, registration_source)
values
  -- Invité il y a 8 jours, sans réponse : relançable.
  ('dddddddd-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000013',
   'ancien@example.com', 'Ana', 'active', 'organizer_import'),
  -- Invité il y a 3 jours : trop tôt.
  ('dddddddd-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000013',
   'recent@example.com', 'Bea', 'active', 'organizer_import'),
  -- A refusé d'être contacté.
  ('dddddddd-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000013',
   'refus@example.com', 'Dom', 'active', 'organizer_import'),
  -- Déjà relancé 3 fois.
  ('dddddddd-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000013',
   'trois@example.com', 'Eva', 'active', 'organizer_import'),
  -- Son dernier envoi a échoué : ce n'est pas une relance, c'est un renvoi.
  ('dddddddd-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-000000000013',
   'echec@example.com', 'Fil', 'active', 'organizer_import');

-- Déjà sur PLUKA.
insert into public.participant_races
  (id, race_id, invite_email, user_id, status, registration_source)
values
  ('dddddddd-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000013',
   'actif@example.com', 'dddddddd-1111-4111-8111-000000000003', 'active', 'organizer_import');

insert into private.participant_contact_optouts (organization_id, email)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'refus@example.com');

insert into public.participant_invitations
  (participant_race_id, email, status, sent_at, expires_at, reminder, last_send_error, revoked_at)
values
  ('dddddddd-0000-4000-8000-000000000001', 'ancien@example.com', 'sent',
   now() - interval '8 days', now() + interval '60 days', false, null, null),
  ('dddddddd-0000-4000-8000-000000000002', 'recent@example.com', 'sent',
   now() - interval '3 days', now() + interval '60 days', false, null, null),
  ('dddddddd-0000-4000-8000-000000000003', 'actif@example.com', 'sent',
   now() - interval '20 days', now() + interval '60 days', false, null, null),
  ('dddddddd-0000-4000-8000-000000000004', 'refus@example.com', 'sent',
   now() - interval '20 days', now() + interval '60 days', false, null, null),
  ('dddddddd-0000-4000-8000-000000000005', 'trois@example.com', 'revoked',
   now() - interval '40 days', now() + interval '60 days', true, null, now() - interval '30 days'),
  ('dddddddd-0000-4000-8000-000000000005', 'trois@example.com', 'revoked',
   now() - interval '30 days', now() + interval '60 days', true, null, now() - interval '20 days'),
  ('dddddddd-0000-4000-8000-000000000005', 'trois@example.com', 'sent',
   now() - interval '20 days', now() + interval '60 days', true, null, null),
  ('dddddddd-0000-4000-8000-000000000006', 'echec@example.com', 'sent',
   now() - interval '20 days', now() + interval '60 days', false, 'BOUNCE', null);

-- ============================================================
-- 1. Qui relance
-- ============================================================

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select public.org_remind_participant_invitations('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'REMIND-01 — un éditeur ne relance pas');
reset role;

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select throws_ok(
  $$ select public.org_count_participant_reminders('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'REMIND-02 — un lecteur ne compte pas les relances');
reset role;

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.org_remind_participant_invitations('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'REMIND-03 — une autre organisation ne relance pas');
reset role;

select pg_temp.act_as('44444444-4444-4444-8444-444444444444');
select throws_ok(
  $$ select * from private.participant_reminder_targets('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'REMIND-04 — la liste des cibles reste côté serveur, même pour un admin');
reset role;

-- ============================================================
-- 2. Qui est relancé
-- ============================================================

select pg_temp.act_as('44444444-4444-4444-8444-444444444444');
select is(
  public.org_count_participant_reminders('aaaaaaaa-0000-4000-8000-000000000012'),
  1, 'REMIND-05 — seul l''invité d''il y a 8 jours, sans réponse, est relançable');
select is(
  public.org_remind_participant_invitations('aaaaaaaa-0000-4000-8000-000000000012'),
  1, 'REMIND-06 — un admin relance');
select is(
  public.org_remind_participant_invitations('aaaaaaaa-0000-4000-8000-000000000012'),
  0, 'REMIND-07 — rejouer le geste ne relance personne deux fois');
reset role;

select is(
  (select array_agg(status::text order by created_at) from public.participant_invitations
   where participant_race_id = 'dddddddd-0000-4000-8000-000000000001'),
  array['revoked', 'pending'],
  'REMIND-08 — l''ancien lien est révoqué, un nouveau part');
select ok(
  (select reminder from public.participant_invitations
   where participant_race_id = 'dddddddd-0000-4000-8000-000000000001' and status = 'pending'),
  'REMIND-09 — la nouvelle invitation est marquée relance');
select is(
  (select count(*)::integer from private.outbox_events o
   join public.participant_invitations i on i.id = o.aggregate_id
   where o.event_type = 'email.participant_invitation'
     and i.participant_race_id::text like 'dddddddd-%'),
  1, 'REMIND-10 — la relance demande son envoi dans la transaction');
select is(
  (select count(*)::integer from public.participant_invitations
   where participant_race_id in ('dddddddd-0000-4000-8000-000000000002',
     'dddddddd-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000004',
     'dddddddd-0000-4000-8000-000000000005', 'dddddddd-0000-4000-8000-000000000006')
     and status = 'pending'),
  0, 'REMIND-11 — trop récent, déjà sur PLUKA, refus, 3 relances ou envoi en échec : personne d''autre');
select is(
  (select (after_data ->> 'count')::integer from private.audit_logs
   where action = 'participant_invitation.remind'
     and entity_id = 'aaaaaaaa-0000-4000-8000-000000000012'
   order by id desc limit 1),
  1, 'REMIND-12 — le geste est au journal, sans adresse');

-- ============================================================
-- 3. PLUKA, et le worker
-- ============================================================

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select is(
  public.org_count_participant_reminders('aaaaaaaa-0000-4000-8000-000000000012'),
  0, 'REMIND-13 — l''équipe PLUKA peut relancer aussi');
reset role;

select is(
  (select reminder from public.worker_claim_participant_invitation(
     (select id from public.participant_invitations
      where participant_race_id = 'dddddddd-0000-4000-8000-000000000001' and status = 'pending'),
     repeat('3', 64))),
  true, 'REMIND-14 — le worker sait qu''il envoie un rappel');

select * from finish();
rollback;
