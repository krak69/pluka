-- PLUKA — Stratégies réutilisables (« Mes stratégies »)
-- Référence : migration 0128 · 04_ENTITLEMENTS §49 · NUTRITION_ENGINE §71 · 02_DATA_MODEL §17.1
--
-- 1. Le coureur garde, renomme et retire ses stratégies.
-- 2. Un autre coureur ne les voit ni ne les change ; anon n'y touche pas.
-- 3. La base refuse un nom vide, un payload qui n'est pas un objet, une stratégie sans version.

begin;

create extension if not exists pgtap;

select plan(10);

\ir _personas.psql

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select lives_ok(
  $$insert into public.library_templates (id, user_id, template_type, name, payload)
    values ('5a5a5a5a-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
            'nutrition_strategy', 'Ultra 8-15 h', '{"version": 1}'::jsonb)$$,
  'STRAT — le coureur garde une stratégie'
);

select lives_ok(
  $$update public.library_templates set name = 'Ultra montagne'
    where id = '5a5a5a5a-0000-4000-8000-000000000001'$$,
  'STRAT — il la renomme'
);

select throws_ok(
  $$insert into public.library_templates (user_id, template_type, name, payload)
    values ('11111111-1111-4111-8111-111111111111', 'nutrition_strategy', '   ', '{"version": 1}'::jsonb)$$,
  '23514', null,
  'STRAT — un nom vide est refusé'
);

select throws_ok(
  $$insert into public.library_templates (user_id, template_type, name, payload)
    values ('11111111-1111-4111-8111-111111111111', 'nutrition_strategy', 'Sans version', '{}'::jsonb)$$,
  '23514', null,
  'STRAT — une stratégie sans version de schéma est refusée'
);

select throws_ok(
  $$insert into public.library_templates (user_id, template_type, name, payload)
    values ('11111111-1111-4111-8111-111111111111', 'bag', 'Liste', '[1, 2]'::jsonb)$$,
  '23514', null,
  'STRAT — un payload qui n''est pas un objet est refusé'
);

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select is(
  (select count(*)::int from public.library_templates
    where id = '5a5a5a5a-0000-4000-8000-000000000001'),
  0,
  'STRAT — un autre coureur ne la voit pas'
);

select throws_ok(
  $$insert into public.library_templates (user_id, template_type, name, payload)
    values ('11111111-1111-4111-8111-111111111111', 'nutrition_strategy', 'Pour toi', '{"version": 1}'::jsonb)$$,
  '42501', null,
  'STRAT — il n''en crée pas au nom d''un autre'
);

delete from public.library_templates where id = '5a5a5a5a-0000-4000-8000-000000000001';

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is(
  (select name from public.library_templates where id = '5a5a5a5a-0000-4000-8000-000000000001'),
  'Ultra montagne',
  'STRAT — ni ne la supprime'
);

delete from public.library_templates where id = '5a5a5a5a-0000-4000-8000-000000000001';

select is(
  (select count(*)::int from public.library_templates
    where id = '5a5a5a5a-0000-4000-8000-000000000001'),
  0,
  'STRAT — son propriétaire la retire'
);

select pg_temp.act_as_anon();

select throws_ok(
  $$select count(*) from public.library_templates$$,
  '42501', null,
  'STRAT — anon ne lit aucune stratégie'
);

select * from finish();
rollback;
