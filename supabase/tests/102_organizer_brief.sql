-- PLUKA — Brief organisateur
-- Référence : migration 0131 ; 03_PRIVACY_RLS §75 à §78, §123, §151 ;
-- ACCEPTANCE §36 ; décisions du 2026-12-05.

begin;

create extension if not exists pgtap;

select plan(24);

\ir _personas.psql

-- L'édition d'Org A court dans 30 jours : le lien peut se créer.
update public.races
set start_datetime = now() + interval '30 days'
where edition_id = 'aaaaaaaa-0000-4000-8000-000000000012';

insert into public.participant_races (race_id, invite_email, status, registration_source) values
  ('aaaaaaaa-0000-4000-8000-000000000013', 'importe-brief@example.com', 'active', 'organizer_import');

-- ------------------------------------------------------------
-- Lire le Brief depuis l'organisation
-- ------------------------------------------------------------

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select isnt(
  public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012'),
  null,
  'BRIEF-01 — un viewer lit le Brief de son édition, généré à la demande');
select is(
  public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') #>> '{content,eventName}',
  (select ev.name from public.events ev join public.editions e on e.event_id = ev.id
   where e.id = 'aaaaaaaa-0000-4000-8000-000000000012'),
  'BRIEF-02 — le contenu nomme l''événement');
select is(
  jsonb_array_length(public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') -> 'content' -> 'races'),
  2,
  'BRIEF-03 — une entrée par épreuve, aucune par coureur');
select is(
  (public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') -> 'content' -> 'races' -> 0 ->> 'registered')::integer,
  (select count(*)::integer from public.participant_races
   where race_id = 'aaaaaaaa-0000-4000-8000-000000000013' and status <> 'archived'),
  'BRIEF-04 — les inscrits sont un compte');
select is(
  public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') -> 'share',
  'null'::jsonb,
  'BRIEF-05 — sans lien, aucun partage');
reset role;

-- Le contenu ne porte ni e-mail, ni identifiant de coureur, ni note privée.
select ok(
  (select b.content::text from public.organizer_briefs b
   where b.edition_id = 'aaaaaaaa-0000-4000-8000-000000000012' and b.race_id is null) !~ '@',
  'BRIEF-06 — aucun e-mail dans le contenu (AC-BRIEF-03)');
select ok(
  (select b.content::text from public.organizer_briefs b
   where b.edition_id = 'aaaaaaaa-0000-4000-8000-000000000012' and b.race_id is null)
    not like '%11111111-1111-4111-8111-111111111111%',
  'BRIEF-07 — aucun identifiant de coureur dans le contenu');
select ok(
  not exists (
    select 1 from jsonb_object_keys(
      (select b.content from public.organizer_briefs b
       where b.edition_id = 'aaaaaaaa-0000-4000-8000-000000000012' and b.race_id is null) -> 'races' -> 0) k
    where k in ('plan', 'nutrition', 'participants', 'userId', 'email')),
  'BRIEF-08 — aucune clé de Plan, de Nutrition ou de participant (AC-BRIEF-04)');

-- Régénérer ne crée pas une seconde ligne.
select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select lives_ok(
  $$ select public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') $$,
  'BRIEF-09 — relire le Brief');
reset role;
select is(
  (select count(*)::integer from public.organizer_briefs
   where edition_id = 'aaaaaaaa-0000-4000-8000-000000000012' and race_id is null),
  1,
  'BRIEF-10 — une seule ligne par édition');

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'BRIEF-11 — une autre organisation est refusée');
reset role;

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'BRIEF-12 — un coureur est refusé, même inscrit');
reset role;

select pg_temp.act_as('99999999-9999-4999-8999-999999999999');
select throws_ok(
  $$ select public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'BRIEF-13 — un ancien membre est refusé');
reset role;

-- La table elle-même reste fermée à l'écriture directe.
select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ update public.organizer_briefs set content = '{}'::jsonb
     where edition_id = 'aaaaaaaa-0000-4000-8000-000000000012' $$,
  '42501', null,
  'BRIEF-14 — même l''owner n''écrit pas le contenu directement');
reset role;

-- ------------------------------------------------------------
-- Le lien de partage
-- ------------------------------------------------------------

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select public.create_organizer_brief_share('aaaaaaaa-0000-4000-8000-000000000012', repeat('a', 64)) $$,
  '42501', null, 'BRIEF-15 — un editor ne partage pas');
reset role;

select pg_temp.act_as('44444444-4444-4444-8444-444444444444');
select throws_ok(
  $$ select public.create_organizer_brief_share('aaaaaaaa-0000-4000-8000-000000000012', 'pas-un-hash') $$,
  '22023', 'INVALID_TOKEN', 'BRIEF-16 — seul un hash SHA-256 est accepté (AC-BRIEF-05)');
select ok(
  public.create_organizer_brief_share('aaaaaaaa-0000-4000-8000-000000000012', repeat('a', 64))
    > now() + interval '30 days',
  'BRIEF-17 — un admin crée le lien ; il expire après la course');
select is(
  public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') -> 'share' ? 'expiresAt',
  true,
  'BRIEF-18 — l''organisation voit l''état du lien, jamais son hash');
reset role;

select pg_temp.act_as_anon();
select is(
  public.organizer_brief_by_token(repeat('a', 64)) ->> 'state',
  'valid',
  'BRIEF-19 — sans compte, le lien rend le Brief');
select is(
  public.organizer_brief_by_token(repeat('b', 64)) ->> 'state',
  'unknown',
  'BRIEF-20 — un autre jeton ne rend rien');
select throws_ok(
  $$ select 1 from public.organizer_briefs $$,
  '42501', null,
  'BRIEF-21 — sans compte, la table n''est pas lisible');
reset role;

select is(
  (select share_open_count from public.organizer_briefs
   where edition_id = 'aaaaaaaa-0000-4000-8000-000000000012' and race_id is null),
  1,
  'BRIEF-22 — une ouverture valide est comptée');

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select lives_ok(
  $$ select public.revoke_organizer_brief_share('aaaaaaaa-0000-4000-8000-000000000012') $$,
  'BRIEF-23 — l''owner révoque le lien');
reset role;

select pg_temp.act_as_anon();
select is(
  public.organizer_brief_by_token(repeat('a', 64)) ->> 'state',
  'unknown',
  'BRIEF-24 — un lien révoqué ne rend plus rien (AC-BRIEF-06)');
reset role;

select * from finish();
rollback;
