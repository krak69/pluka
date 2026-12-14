-- PLUKA — Inscription fermée pendant la bêta privée
-- Référence : migration 0154 · AGENTS §91
--
-- Le hook « before user created » n'accepte qu'une adresse réservée pour la
-- bêta ou invitée (participant, équipe d'organisation, équipe PLUKA).

begin;

create extension if not exists pgtap;

select plan(12);

\ir _personas.psql

create function pg_temp.verdict(p_email text) returns jsonb language sql as $$
  select public.hook_before_user_created(jsonb_build_object('user', jsonb_build_object('email', p_email)))
$$;

-- ------------------------------------------------------------
-- Refusé
-- ------------------------------------------------------------

select is(
  pg_temp.verdict('inconnu@exemple.fr') -> 'error' ->> 'message', 'pluka_private_beta',
  'SIGNUP-01 — une adresse inconnue est refusée');
select is(
  (pg_temp.verdict('inconnu@exemple.fr') -> 'error' ->> 'http_code')::integer, 403,
  'SIGNUP-02 — le refus est un 403');
select ok(
  pg_temp.verdict(null) ? 'error',
  'SIGNUP-03 — sans adresse, refusé');

insert into private.beta_access_reservations (email, ends_at) values
  ('reserve@exemple.fr', now() + interval '30 days'),
  ('reserve-passe@exemple.fr', now() - interval '1 day');

select ok(
  pg_temp.verdict('reserve-passe@exemple.fr') ? 'error',
  'SIGNUP-04 — une réservation échue ne suffit plus');

insert into public.organization_invitations (organization_id, email, role, status, expires_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'equipe@exemple.fr', 'editor', 'sent', now() + interval '7 days'),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'revoque@exemple.fr', 'editor', 'revoked', now() + interval '7 days'),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'expire@exemple.fr', 'editor', 'sent', now() - interval '1 day');

select ok(
  pg_temp.verdict('revoque@exemple.fr') ? 'error',
  'SIGNUP-05 — une invitation retirée ne suffit pas');
select ok(
  pg_temp.verdict('expire@exemple.fr') ? 'error',
  'SIGNUP-06 — une invitation échue ne suffit pas');

-- ------------------------------------------------------------
-- Accepté
-- ------------------------------------------------------------

select is(
  pg_temp.verdict('Reserve@Exemple.fr'), '{}'::jsonb,
  'SIGNUP-07 — une adresse réservée pour la bêta est acceptée, casse ignorée');
select is(
  pg_temp.verdict('equipe@exemple.fr'), '{}'::jsonb,
  'SIGNUP-08 — une invitation dans l''équipe d''une organisation suffit');

insert into public.staff_invitations (email, staff_role, status, expires_at) values
  ('staff@exemple.fr', 'support', 'pending', now() + interval '7 days');
select is(
  pg_temp.verdict('staff@exemple.fr'), '{}'::jsonb,
  'SIGNUP-09 — une invitation dans l''équipe PLUKA suffit');

insert into public.participant_races (id, race_id, invite_email, status, registration_source) values
  ('aaaaaaaa-0000-4000-8000-0000000005a1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'participant@exemple.fr', 'active', 'organizer_import');
insert into public.participant_invitations (participant_race_id, email, token_hash, status, expires_at) values
  ('aaaaaaaa-0000-4000-8000-0000000005a1', 'participant@exemple.fr', repeat('a', 64), 'sent',
   now() + interval '30 days');
select is(
  pg_temp.verdict('participant@exemple.fr'), '{}'::jsonb,
  'SIGNUP-10 — une invitation de participant suffit');

-- ------------------------------------------------------------
-- Qui peut l'appeler
-- ------------------------------------------------------------

select ok(
  has_function_privilege('supabase_auth_admin', 'public.hook_before_user_created(jsonb)', 'execute'),
  'SIGNUP-11 — Supabase Auth peut appeler le hook');
select ok(
  not has_function_privilege('anon', 'public.hook_before_user_created(jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'public.hook_before_user_created(jsonb)', 'execute'),
  'SIGNUP-12 — un visiteur ou un coureur ne peut pas sonder la liste');

select * from finish();
rollback;
