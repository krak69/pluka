-- PLUKA — La modération corrige la catégorie d'un sujet
-- Référence : migration 0118 · 03_PRIVACY_RLS §55
--
-- 1. Owner, admin de l'organisation et admin PLUKA changent la catégorie ;
--    le journal garde l'ancienne et la nouvelle ; la même catégorie ne change
--    rien et n'écrit rien.
-- 2. L'auteur, un autre participant, editor, viewer, une autre organisation :
--    refusés. Un sujet supprimé ne se recatégorise pas ; un sujet masqué, si.

begin;

create extension if not exists pgtap;

select plan(12);

\ir _personas.psql

insert into public.participant_races (id, race_id, user_id, status) values
  ('aaaaaaaa-0000-4000-8000-000000000481', 'aaaaaaaa-0000-4000-8000-000000000014',
   '22222222-2222-4222-8222-222222222222', 'active');

insert into public.community_threads (id, edition_id, author_user_id, category, title, body, status) values
  ('aaaaaaaa-0000-4000-8000-000000000491', 'aaaaaaaa-0000-4000-8000-000000000012',
   '11111111-1111-4111-8111-111111111111', 'other', 'Navette depuis la gare ?', '', 'published'),
  ('aaaaaaaa-0000-4000-8000-000000000492', 'aaaaaaaa-0000-4000-8000-000000000012',
   '11111111-1111-4111-8111-111111111111', 'other', 'Sujet supprimé', '', 'deleted'),
  ('aaaaaaaa-0000-4000-8000-000000000493', 'aaaaaaaa-0000-4000-8000-000000000012',
   '22222222-2222-4222-8222-222222222222', 'other', 'Sujet masqué', '', 'hidden');

-- ============================================================
-- 1. La modération recatégorise
-- ============================================================

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select lives_ok(
  $$ select public.set_community_thread_category('aaaaaaaa-0000-4000-8000-000000000491', 'logistics') $$,
  'l''owner range le sujet dans Logistique'
);
select lives_ok(
  $$ select public.set_community_thread_category('aaaaaaaa-0000-4000-8000-000000000491', 'logistics') $$,
  'la même catégorie une seconde fois ne lève rien'
);

reset role;
select is(
  (select category::text from public.community_threads where id = 'aaaaaaaa-0000-4000-8000-000000000491'),
  'logistics',
  'la catégorie a changé'
);
select results_eq(
  $$ select actor_user_id, after_data ->> 'categoryFrom', after_data ->> 'categoryTo'
     from private.audit_logs
     where entity_id = 'aaaaaaaa-0000-4000-8000-000000000491' and action = 'community.recategorize' $$,
  $$ values ('33333333-3333-4333-8333-333333333333'::uuid, 'other'::text, 'logistics'::text) $$,
  'une seule entrée d''audit, l''ancienne et la nouvelle catégorie'
);

select pg_temp.act_as('44444444-4444-4444-8444-444444444444');
select lives_ok(
  $$ select public.set_community_thread_category('aaaaaaaa-0000-4000-8000-000000000493', 'race') $$,
  'l''admin de l''organisation recatégorise un sujet masqué'
);

reset role;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select lives_ok(
  $$ select public.set_community_thread_category('aaaaaaaa-0000-4000-8000-000000000491', 'race') $$,
  'l''admin PLUKA aussi'
);

-- ============================================================
-- 2. Refus
-- ============================================================

reset role;
select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.set_community_thread_category('aaaaaaaa-0000-4000-8000-000000000491', 'other') $$,
  '42501', null,
  'l''auteur ne recatégorise pas lui-même'
);

reset role;
select pg_temp.act_as('22222222-2222-4222-8222-222222222222');
select throws_ok(
  $$ select public.set_community_thread_category('aaaaaaaa-0000-4000-8000-000000000491', 'other') $$,
  '42501', null,
  'un autre participant non plus'
);

reset role;
select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select public.set_community_thread_category('aaaaaaaa-0000-4000-8000-000000000491', 'other') $$,
  '42501', null,
  'ni l''editor de l''organisation'
);

reset role;
select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.set_community_thread_category('aaaaaaaa-0000-4000-8000-000000000491', 'other') $$,
  '42501', null,
  'ni une autre organisation'
);

reset role;
select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.set_community_thread_category('aaaaaaaa-0000-4000-8000-000000000492', 'race') $$,
  '55000', 'THREAD_DELETED',
  'un sujet supprimé par son auteur ne se recatégorise pas'
);
select throws_ok(
  $$ update public.community_threads set category = 'review'
     where id = 'aaaaaaaa-0000-4000-8000-000000000491' $$,
  '42501', null,
  'toujours pas d''écriture directe'
);

select * from finish();
rollback;
