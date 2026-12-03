-- PLUKA — « Mes produits nutrition » dans la bibliothèque
-- Référence : migration 0122 · 00_PRODUCT_SPEC §20 · 04_ENTITLEMENTS §48 ·
-- NUTRITION_ENGINE §58 · 03_PRIVACY_RLS §39
--
-- 1. Où sert chaque produit : la stratégie la plus récente de chaque
--    participation et celle de chaque sortie, activées ; jamais celles d'un autre.
-- 2. Retirer un produit : seulement le sien ; il sort de toutes ses
--    stratégies, une pièce de sac garde son nom, une prise modifiée son libellé.
-- 3. Favori : le sien seulement.

begin;

create extension if not exists pgtap;

select plan(15);

\ir _personas.psql

-- Deux produits de plus pour le coureur A ; la purée maison (…053) vient des personas.
insert into public.user_nutrition_products
  (id, user_id, custom_name, custom_category, custom_carbs_g)
values
  ('bbbbbbbb-0000-4000-8000-0000000009b1', '11111111-1111-4111-8111-111111111111',
   'Gel citron', 'gel', 25),
  ('bbbbbbbb-0000-4000-8000-0000000009b2', '11111111-1111-4111-8111-111111111111',
   'Barre ancienne', 'bar', 30);

-- Sa course : la stratégie du Plan actif utilise la purée et le gel…
update public.nutrition_plans
   set selected_user_product_ids = array[
     'aaaaaaaa-0000-4000-8000-000000000053',
     'bbbbbbbb-0000-4000-8000-0000000009b1']::uuid[]
 where id = 'aaaaaaaa-0000-4000-8000-000000000051';

-- …une ancienne version du Plan, plus ancienne, utilisait la barre.
insert into public.race_plans
  (id, participant_race_id, version, engine_version,
   initial_target_duration_seconds, target_duration_seconds, status)
values
  ('bbbbbbbb-0000-4000-8000-0000000009c1', 'aaaaaaaa-0000-4000-8000-000000000031',
   2, 'plan-1.0.0', 43200, 43200, 'superseded');

insert into public.nutrition_plans
  (id, race_plan_id, carbs_target_g_per_hour, hydration_target_ml_per_hour,
   sodium_target_mg_per_hour, engine_version, selected_user_product_ids, generated_at)
values
  ('bbbbbbbb-0000-4000-8000-0000000009c2', 'bbbbbbbb-0000-4000-8000-0000000009c1',
   60, 500, 400, 'nutrition-1.0.0',
   array['bbbbbbbb-0000-4000-8000-0000000009b2', 'aaaaaaaa-0000-4000-8000-000000000053']::uuid[],
   now() - interval '1 day');

-- Une prise modifiée avec la purée, et la purée dans un sac.
insert into public.nutrition_waypoint_items
  (id, nutrition_waypoint_id, user_nutrition_product_id, generic_label, action, carbs_g)
values
  ('bbbbbbbb-0000-4000-8000-0000000009d1', 'aaaaaaaa-0000-4000-8000-000000000052',
   'aaaaaaaa-0000-4000-8000-000000000053', 'Purée maison patate douce', 'consume', 20);

insert into public.bag_items (id, bag_id, item_type, user_nutrition_product_id) values
  ('bbbbbbbb-0000-4000-8000-0000000009d2', 'aaaaaaaa-0000-4000-8000-000000000103',
   'nutrition', 'aaaaaaaa-0000-4000-8000-000000000053');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

-- Deux sorties : l'une a sa Nutrition avec la purée, l'autre l'a désactivée.
select public.create_outing(
  '{"id": "bbbbbbbb-0000-4000-8000-0000000009e1", "name": "Boucle du lac",
    "plannedDurationSeconds": 7200, "distanceKm": 18}'::jsonb,
  'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.15 45.95 1100, 6.2 46.0 820)',
  '[
    {"name": "Départ", "pointType": "start", "distanceKm": 0, "plannedElapsedSeconds": 0},
    {"name": "Arrivée", "pointType": "finish", "distanceKm": 18, "plannedElapsedSeconds": 7200}
  ]'::jsonb,
  null
);
select public.create_outing(
  '{"id": "bbbbbbbb-0000-4000-8000-0000000009e2", "name": "Sortie en pause",
    "plannedDurationSeconds": 3600, "distanceKm": 9}'::jsonb,
  'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.2 46.0 820)',
  '[
    {"name": "Départ", "pointType": "start", "distanceKm": 0, "plannedElapsedSeconds": 0},
    {"name": "Arrivée", "pointType": "finish", "distanceKm": 9, "plannedElapsedSeconds": 3600}
  ]'::jsonb,
  null
);
select public.save_outing_nutrition(
  'bbbbbbbb-0000-4000-8000-0000000009e1', 60, 500, 500, null, 50,
  array['aaaaaaaa-0000-4000-8000-000000000053']::uuid[], 2, 500, null,
  'nutrition-1.2.0', 'nutrition-config-1.0.0', repeat('a', 64), '{}'::jsonb);
select public.save_outing_nutrition(
  'bbbbbbbb-0000-4000-8000-0000000009e2', 60, 500, 500, null, 50,
  array['bbbbbbbb-0000-4000-8000-0000000009b2']::uuid[], 2, 500, null,
  'nutrition-1.2.0', 'nutrition-config-1.0.0', repeat('b', 64), '{}'::jsonb);
select public.disable_outing_nutrition('bbbbbbbb-0000-4000-8000-0000000009e2');

-- ============================================================
-- 1. Où sert chaque produit
-- ============================================================

select results_eq(
  $$ select user_product_id::text || ' ' || kind || ' ' || target_id::text || ' ' || label
     from public.my_nutrition_product_usage()
     order by kind, label, user_product_id $$,
  $$ values
     ('aaaaaaaa-0000-4000-8000-000000000053 outing bbbbbbbb-0000-4000-8000-0000000009e1 Boucle du lac'),
     ('aaaaaaaa-0000-4000-8000-000000000053 race aaaaaaaa-0000-4000-8000-000000000031 80K'),
     ('bbbbbbbb-0000-4000-8000-0000000009b1 race aaaaaaaa-0000-4000-8000-000000000031 80K') $$,
  'LIB-N — la stratégie la plus récente de sa course et celle de sa sortie ; ni l''ancienne version, ni la sortie désactivée'
);

select is(
  (select count(*) from public.my_nutrition_product_usage()
   where user_product_id = 'bbbbbbbb-0000-4000-8000-0000000009b2'),
  0::bigint,
  'LIB-N — la barre ne sert plus : ancienne version du Plan, sortie désactivée'
);

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select is(
  (select count(*) from public.my_nutrition_product_usage()),
  0::bigint,
  'LIB-N — le coureur B ne voit rien des stratégies de A'
);

-- ============================================================
-- 2. Retirer un produit
-- ============================================================

select throws_ok(
  $$ select public.remove_my_nutrition_product('aaaaaaaa-0000-4000-8000-000000000053') $$,
  '42501', 'produit introuvable',
  'LIB-N — B ne retire pas le produit de A'
);

-- Favori : la RLS borne la mise à jour au propriétaire.
update public.user_nutrition_products set favorite = true
 where id = 'aaaaaaaa-0000-4000-8000-000000000053';

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is(
  (select favorite from public.user_nutrition_products
   where id = 'aaaaaaaa-0000-4000-8000-000000000053'),
  false,
  'LIB-N — B ne met pas en favori le produit de A'
);

update public.user_nutrition_products set favorite = true
 where id = 'bbbbbbbb-0000-4000-8000-0000000009b1';

select is(
  (select favorite from public.user_nutrition_products
   where id = 'bbbbbbbb-0000-4000-8000-0000000009b1'),
  true,
  'LIB-N — A met son gel en favori'
);

select lives_ok(
  $$ select public.remove_my_nutrition_product('aaaaaaaa-0000-4000-8000-000000000053') $$,
  'LIB-N — A retire sa purée'
);

select is(
  (select count(*) from public.user_nutrition_products
   where id = 'aaaaaaaa-0000-4000-8000-000000000053'),
  0::bigint,
  'LIB-N — la purée a quitté ses produits'
);

select is(
  (select selected_user_product_ids from public.nutrition_plans
   where id = 'aaaaaaaa-0000-4000-8000-000000000051'),
  array['bbbbbbbb-0000-4000-8000-0000000009b1']::uuid[],
  'LIB-N — la stratégie de la course la perd, et garde le gel'
);

select is(
  (select selected_user_product_ids from public.nutrition_plans
   where id = 'bbbbbbbb-0000-4000-8000-0000000009c2'),
  array['bbbbbbbb-0000-4000-8000-0000000009b2']::uuid[],
  'LIB-N — l''ancienne version du Plan aussi : son prochain usage ne sera pas refusé'
);

select is(
  (select selected_user_product_ids from public.nutrition_plans
   where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009e1'),
  '{}'::uuid[],
  'LIB-N — la stratégie de la sortie la perd'
);

reset role;

select is(
  (select row(user_nutrition_product_id is null, generic_label)::text
   from public.nutrition_waypoint_items where id = 'bbbbbbbb-0000-4000-8000-0000000009d1'),
  row(true, 'Purée maison patate douce')::text,
  'LIB-N — la prise modifiée garde son libellé, sans produit : elle ne peut que revenir à PLUKA'
);

select is(
  (select row(item_type, label, user_nutrition_product_id is null)::text
   from public.bag_items where id = 'bbbbbbbb-0000-4000-8000-0000000009d2'),
  row('free_text'::public.bag_item_type, 'Purée maison patate douce', true)::text,
  'LIB-N — la pièce du sac garde le nom du produit, en texte libre'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select public.remove_my_nutrition_product('aaaaaaaa-0000-4000-8000-000000000053') $$,
  '42501', 'produit introuvable',
  'LIB-N — un produit déjà retiré est introuvable'
);

select ok(
  not has_function_privilege('anon', 'public.remove_my_nutrition_product(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.my_nutrition_product_usage()', 'execute'),
  'LIB-N — fermé aux anonymes'
);

select * from finish();
rollback;
