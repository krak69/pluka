-- PLUKA — Modèles de sacs (« Ma bibliothèque › Sacs »)
-- Référence : migration 0147 · 04_ENTITLEMENTS §48 · 02_DATA_MODEL §17.1
--
-- 1. Le coureur garde, modifie et retire ses modèles de sacs.
-- 2. Un autre coureur ne les voit ni ne les change.
-- 3. La base refuse un modèle sans version ou sans liste de pièces.

begin;

create extension if not exists pgtap;

select plan(8);

\ir _personas.psql

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select lives_ok(
  $$insert into public.library_templates (id, user_id, template_type, name, payload)
    values ('5b5b5b5b-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
            'bag', 'Assistance nuit',
            '{"version": 1, "items": [{"label": "Frontale", "quantity": 1}]}'::jsonb)$$,
  'BAGTPL — le coureur garde un modèle de sac'
);

select lives_ok(
  $$update public.library_templates
      set payload = '{"version": 1, "items": []}'::jsonb, name = 'Nuit'
    where id = '5b5b5b5b-0000-4000-8000-000000000001'$$,
  'BAGTPL — il le modifie'
);

select throws_ok(
  $$insert into public.library_templates (user_id, template_type, name, payload)
    values ('11111111-1111-4111-8111-111111111111', 'bag', 'Sans version', '{"items": []}'::jsonb)$$,
  '23514', null,
  'BAGTPL — un modèle sans version est refusé'
);

select throws_ok(
  $$insert into public.library_templates (user_id, template_type, name, payload)
    values ('11111111-1111-4111-8111-111111111111', 'bag', 'Sans pièces', '{"version": 1, "items": "x"}'::jsonb)$$,
  '23514', null,
  'BAGTPL — un modèle sans liste de pièces est refusé'
);

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select is(
  (select count(*)::int from public.library_templates
    where id = '5b5b5b5b-0000-4000-8000-000000000001'),
  0,
  'BAGTPL — un autre coureur ne le voit pas'
);

update public.library_templates set name = 'À moi'
  where id = '5b5b5b5b-0000-4000-8000-000000000001';
delete from public.library_templates where id = '5b5b5b5b-0000-4000-8000-000000000001';

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is(
  (select name from public.library_templates where id = '5b5b5b5b-0000-4000-8000-000000000001'),
  'Nuit',
  'BAGTPL — ni ne le modifie ni ne le supprime'
);

delete from public.library_templates where id = '5b5b5b5b-0000-4000-8000-000000000001';

select is(
  (select count(*)::int from public.library_templates
    where id = '5b5b5b5b-0000-4000-8000-000000000001'),
  0,
  'BAGTPL — le propriétaire le retire'
);

select pg_temp.act_as_anon();

select throws_ok(
  $$select count(*) from public.library_templates$$,
  '42501', null,
  'BAGTPL — anon n''y touche pas'
);

select * from finish();
rollback;
