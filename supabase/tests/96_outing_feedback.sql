-- PLUKA — Le retour d'une sortie test
-- Référence : migration 0125 · 00_PRODUCT_SPEC §19.5 · 03_PRIVACY_RLS §39
--
-- 1. Le coureur enregistre et relit le retour de sa sortie.
-- 2. Les réponses ne prennent que les valeurs des questions ; la note est bornée.
-- 3. Un autre coureur ne lit ni n'écrit le retour de cette sortie.

begin;

create extension if not exists pgtap;

select plan(10);

\ir _personas.psql

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select public.create_outing(
  jsonb_build_object(
    'id', 'bbbbbbbb-0000-4000-8000-000000000a01',
    'name', 'Sortie test',
    'timezone', 'Europe/Paris',
    'distanceKm', 18
  ),
  'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.15 45.95 1100, 6.2 46.0 820)',
  jsonb_build_array(
    jsonb_build_object('name', 'Départ', 'pointType', 'start', 'distanceKm', 0),
    jsonb_build_object('name', 'Arrivée', 'pointType', 'finish', 'distanceKm', 18)
  ),
  null
);

-- ============================================================
-- 1. Le coureur et son retour
-- ============================================================

select lives_ok(
  $$insert into public.outing_feedback
      (outing_id, strategy_ease, ate_enough, drank_enough, digestion, notes)
    values ('bbbbbbbb-0000-4000-8000-000000000a01', 'hard', 'not_enough', 'yes', 'good',
            'Un gel de plus en fin de sortie')$$,
  'OUT-FB — le coureur enregistre le retour de sa sortie'
);

select lives_ok(
  $$update public.outing_feedback set drank_enough = 'not_enough'
    where outing_id = 'bbbbbbbb-0000-4000-8000-000000000a01'$$,
  'OUT-FB — et le corrige'
);

select results_eq(
  $$select strategy_ease, ate_enough, drank_enough, digestion
      from public.outing_feedback
     where outing_id = 'bbbbbbbb-0000-4000-8000-000000000a01'$$,
  $$values ('hard'::text, 'not_enough'::text, 'not_enough'::text, 'good'::text)$$,
  'OUT-FB — il relit ses réponses'
);

-- ============================================================
-- 2. Les valeurs des questions
-- ============================================================

select throws_ok(
  $$update public.outing_feedback set ate_enough = 'beaucoup'
    where outing_id = 'bbbbbbbb-0000-4000-8000-000000000a01'$$,
  '23514', null,
  'OUT-FB — « assez mangé » ne prend que oui, pas assez ou trop'
);

select throws_ok(
  $$update public.outing_feedback set drank_enough = 'too_much'
    where outing_id = 'bbbbbbbb-0000-4000-8000-000000000a01'$$,
  '23514', null,
  'OUT-FB — « assez bu » ne prend que oui ou pas assez'
);

select throws_ok(
  $$update public.outing_feedback set notes = repeat('x', 1001)
    where outing_id = 'bbbbbbbb-0000-4000-8000-000000000a01'$$,
  '23514', null,
  'OUT-FB — ce que le coureur changerait tient en 1 000 caractères'
);

-- ============================================================
-- 3. Un autre coureur
-- ============================================================

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select is_empty(
  $$select 1 from public.outing_feedback
     where outing_id = 'bbbbbbbb-0000-4000-8000-000000000a01'$$,
  'OUT-FB — un autre coureur ne lit pas ce retour'
);

update public.outing_feedback set notes = 'réécrit'
 where outing_id = 'bbbbbbbb-0000-4000-8000-000000000a01';

select throws_ok(
  $$insert into public.outing_feedback (outing_id, strategy_ease)
    values ('bbbbbbbb-0000-4000-8000-000000000a01', 'easy')$$,
  '42501', null,
  'OUT-FB — ni n’écrit de retour sur la sortie d’un autre'
);

-- L'organisation d'une course n'y a pas accès davantage (03 §39).
select pg_temp.act_as('33333333-3333-4333-8333-333333333333');

select is_empty(
  $$select 1 from public.outing_feedback$$,
  'OUT-FB — l’organisation ne lit aucun retour de sortie'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is(
  (select notes from public.outing_feedback
    where outing_id = 'bbbbbbbb-0000-4000-8000-000000000a01'),
  'Un gel de plus en fin de sortie',
  'OUT-FB — la mise à jour d’un autre coureur n’a rien touché'
);

select * from finish();

rollback;
