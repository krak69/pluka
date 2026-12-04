-- PLUKA — Le bilan après-course
-- Référence : migration 0126 · 00_PRODUCT_SPEC §23 · 02_DATA_MODEL §9.3
-- · 03_PRIVACY_RLS §56 · ACCEPTANCE AC-POST-01, AC-POST-02, AC-POST-04
--
-- 1. Le coureur enregistre son bilan ; le statut de sa participation suit.
-- 2. Sans le module complet, seuls le statut et le temps changent.
-- 3. Un non-partant n'a pas de temps.
-- 4. Pas avant le jour du départ ; pas sur la course d'un autre.
-- 5. Les écritures directes sur la table sont fermées ; l'organisation ne lit rien.

begin;

create extension if not exists pgtap;

select plan(15);

\ir _personas.psql

-- Une course à venir pour Runner A : son bilan n'est pas encore ouvert.
insert into public.races
  (id, edition_id, name, slug, distance_km, start_datetime, timezone, status, public_visibility)
values
  ('aaaaaaaa-0000-4000-8000-0000000000f1', 'aaaaaaaa-0000-4000-8000-000000000012',
   'Futur 30K', 'futur-30k', 30, now() + interval '30 days', 'Europe/Paris', 'published',
   'public');

insert into public.participant_races (id, race_id, user_id) values
  ('aaaaaaaa-0000-4000-8000-0000000000f2', 'aaaaaaaa-0000-4000-8000-0000000000f1',
   '11111111-1111-4111-8111-111111111111');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

-- ============================================================
-- 1. Le bilan complet, et le statut qui suit
-- ============================================================

select lives_ok(
  $$select public.save_post_race_review(
      'aaaaaaaa-0000-4000-8000-000000000031', 'cutoff', true, 37800,
      p_overall_feeling => 'difficult', p_plan_accuracy => 'optimistic',
      p_change_text => 'Partir moins vite', p_private_note => 'Genou gauche')$$,
  'POST — le coureur enregistre son bilan complet'
);

select results_eq(
  $$select result_status::text, actual_duration_seconds, overall_feeling::text,
           plan_accuracy::text, change_text, private_note
      from public.post_race_reviews
     where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'$$,
  $$values ('cutoff', 37800, 'difficult', 'optimistic', 'Partir moins vite', 'Genou gauche')$$,
  'POST — il relit ses réponses, sur la ligne existante'
);

select is(
  (select status::text from public.participant_races
    where id = 'aaaaaaaa-0000-4000-8000-000000000031'),
  'dnf',
  'POST — hors délai : la participation passe en DNF'
);

-- ============================================================
-- 2. Statut et temps seuls
-- ============================================================

select lives_ok(
  $$select public.save_post_race_review(
      'aaaaaaaa-0000-4000-8000-000000000031', 'finisher', false, 36000)$$,
  'POST — statut et temps seuls'
);

select results_eq(
  $$select result_status::text, actual_duration_seconds, overall_feeling::text, private_note
      from public.post_race_reviews
     where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'$$,
  $$values ('finisher', 36000, 'difficult', 'Genou gauche')$$,
  'POST — le reste du bilan est gardé tel quel (04 §54)'
);

select is(
  (select status::text from public.participant_races
    where id = 'aaaaaaaa-0000-4000-8000-000000000031'),
  'finished',
  'POST — corriger le bilan corrige le statut (AC-POST-04)'
);

-- ============================================================
-- 3. Non-partant
-- ============================================================

select public.save_post_race_review(
  'aaaaaaaa-0000-4000-8000-000000000031', 'dns', false, 3600);

select results_eq(
  $$select r.actual_duration_seconds, pr.status::text
      from public.post_race_reviews r
      join public.participant_races pr on pr.id = r.participant_race_id
     where r.participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'$$,
  $$values (null::integer, 'dns')$$,
  'POST — un non-partant n’a pas de temps, et sa participation passe en DNS'
);

-- ============================================================
-- 4. Avant le départ, ou la course d'un autre
-- ============================================================

select throws_ok(
  $$select public.save_post_race_review(
      'aaaaaaaa-0000-4000-8000-0000000000f2', 'finisher', false, 10800)$$,
  '55000', null,
  'POST — pas de bilan avant le jour du départ'
);

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select throws_ok(
  $$select public.save_post_race_review(
      'aaaaaaaa-0000-4000-8000-000000000031', 'dnf', true, 600,
      p_private_note => 'réécrit')$$,
  '42501', null,
  'POST — un autre coureur n’écrit pas le bilan de Runner A'
);

select is_empty(
  $$select 1 from public.post_race_reviews$$,
  'POST — ni ne le lit'
);

-- ============================================================
-- 5. Écritures directes fermées, organisation aveugle
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$insert into public.post_race_reviews (participant_race_id, result_status)
    values ('aaaaaaaa-0000-4000-8000-0000000000f2', 'finisher')$$,
  '42501', null,
  'POST — le coureur n’écrit pas la table directement'
);

update public.post_race_reviews set private_note = 'direct'
 where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031';

select is(
  (select private_note from public.post_race_reviews
    where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'),
  'Genou gauche',
  'POST — ni ne la met à jour sans la fonction'
);

select throws_ok(
  $$select public.save_post_race_review(
      'aaaaaaaa-0000-4000-8000-000000000031', 'finisher', true, 36000,
      p_private_note => repeat('x', 4001))$$,
  '23514', null,
  'POST — la note privée tient en 4 000 caractères'
);

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');

select is_empty(
  $$select 1 from public.post_race_reviews$$,
  'POST — l’organisation ne lit aucun bilan (AC-POST-02)'
);

select throws_ok(
  $$select public.save_post_race_review(
      'aaaaaaaa-0000-4000-8000-000000000031', 'finisher', false, 36000)$$,
  '42501', null,
  'POST — ni ne l’écrit, propriétaire compris'
);

select * from finish();

rollback;
