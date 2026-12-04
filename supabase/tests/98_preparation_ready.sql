-- PLUKA — « Je suis prêt »
-- Référence : migration 0127 · 00_PRODUCT_SPEC §11 · 02_DATA_MODEL §9.3
--
-- 1. Le coureur se déclare prêt, puis revient dessus.
-- 2. Pas sur une participation close, ni sur celle d'un autre, ni sans session.

begin;

create extension if not exists pgtap;

select plan(6);

\ir _personas.psql

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select lives_ok(
  $$select public.set_preparation_ready('aaaaaaaa-0000-4000-8000-000000000031', true)$$,
  'PREP — le coureur se déclare prêt'
);

select is(
  (select preparation_state::text from public.participant_races
    where id = 'aaaaaaaa-0000-4000-8000-000000000031'),
  'ready',
  'PREP — sa participation est prête'
);

select public.set_preparation_ready('aaaaaaaa-0000-4000-8000-000000000031', false);

select is(
  (select preparation_state::text from public.participant_races
    where id = 'aaaaaaaa-0000-4000-8000-000000000031'),
  'to_prepare',
  'PREP — « Pas encore » retire la déclaration'
);

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select throws_ok(
  $$select public.set_preparation_ready('aaaaaaaa-0000-4000-8000-000000000031', true)$$,
  '42501', null,
  'PREP — un autre coureur ne déclare rien à sa place'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select public.save_post_race_review('aaaaaaaa-0000-4000-8000-000000000031', 'finisher', false, 36000);

select throws_ok(
  $$select public.set_preparation_ready('aaaaaaaa-0000-4000-8000-000000000031', true)$$,
  '42501', null,
  'PREP — une participation close ne se déclare plus prête'
);

select pg_temp.act_as_anon();

select throws_ok(
  $$select public.set_preparation_ready('aaaaaaaa-0000-4000-8000-000000000031', true)$$,
  '42501', null,
  'PREP — sans session, rien'
);

select * from finish();

rollback;
