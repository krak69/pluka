-- PLUKA — Nutrition d'une sortie
-- Référence : migration 0121 · 00_PRODUCT_SPEC §19.3 · NUTRITION_ENGINE §5,
-- §8, §70 · 03_PRIVACY_RLS §39
--
-- 1. Le coureur règle la Nutrition de sa sortie ; un nouveau réglage
--    remplace le précédent, sans seconde stratégie.
-- 2. Seuls ses produits ; jamais la sortie d'un autre, ni sa stratégie.
-- 3. La course liée n'est jamais touchée.
-- 4. Désactiver garde les réglages ; supprimer la sortie emporte sa Nutrition.
-- 5. L'export des données du coureur la contient.

begin;

create extension if not exists pgtap;

select plan(15);

\ir _personas.psql

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

-- Une sortie personnelle : sa création n'écrit rien au ledger (0120).
select public.create_outing(
  '{"id": "aaaaaaaa-0000-4000-8000-000000000921", "name": "Boucle du lac",
    "plannedDurationSeconds": 7200, "distanceKm": 18}'::jsonb,
  'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.15 45.95 1100, 6.2 46.0 820)',
  '[
    {"name": "Départ", "pointType": "start", "distanceKm": 0, "plannedElapsedSeconds": 0},
    {"name": "Fontaine", "pointType": "water", "distanceKm": 9, "plannedElapsedSeconds": 3700},
    {"name": "Arrivée", "pointType": "finish", "distanceKm": 18, "plannedElapsedSeconds": 7200}
  ]'::jsonb,
  null
);

insert into public.user_nutrition_products
  (id, user_id, custom_name, custom_category, custom_carbs_g)
values
  ('bbbbbbbb-0000-4000-8000-0000000009a1', '11111111-1111-4111-8111-111111111111',
   'Gel maison', 'gel', 25);

create temp table t_race_before on commit drop as
select id, carbs_target_g_per_hour, selected_user_product_ids, updated_at
from public.nutrition_plans
where race_plan_id is not null;

-- ============================================================
-- 1. Régler
-- ============================================================

select lives_ok(
  $$ select public.save_outing_nutrition(
       'aaaaaaaa-0000-4000-8000-000000000921', 60, 500, 600, null, 50,
       array['bbbbbbbb-0000-4000-8000-0000000009a1']::uuid[], 2, 500, null,
       'nutrition-1.1.0', 'nutrition-config-1.0.0', repeat('a', 64), '{}'::jsonb) $$,
  'OUT-N — le coureur règle la Nutrition de sa sortie'
);

select is(
  (select row(carbs_target_g_per_hour, hydration_target_ml_per_hour, enabled,
              selected_user_product_ids, race_plan_id is null)::text
   from public.nutrition_plans where outing_id = 'aaaaaaaa-0000-4000-8000-000000000921'),
  row(60.00::numeric(6,2), 500, true,
      array['bbbbbbbb-0000-4000-8000-0000000009a1']::uuid[], true)::text,
  'OUT-N — la stratégie porte la sortie, ses cibles et ses produits'
);

select is(
  (select row(placement_mode, placement_density, reserve_percent)::text
   from public.nutrition_plans where outing_id = 'aaaaaaaa-0000-4000-8000-000000000921'),
  row('smart', 'auto', 0.00::numeric(5,2))::text,
  'OUT-N — placement Intelligent, sans réserve : l''interface légère (§19.3)'
);

select lives_ok(
  $$ select public.save_outing_nutrition(
       'aaaaaaaa-0000-4000-8000-000000000921', 75, 450, 500, 100, 100,
       '{}'::uuid[], 1, 600, 1500,
       'nutrition-1.1.0', 'nutrition-config-1.0.0', repeat('b', 64), '{}'::jsonb) $$,
  'OUT-N — un nouveau réglage s''enregistre'
);

select is(
  (select count(*)::int from public.nutrition_plans
   where outing_id = 'aaaaaaaa-0000-4000-8000-000000000921'),
  1,
  'OUT-N — il remplace le précédent : une stratégie par sortie'
);

select is(
  (select row(carbs_target_g_per_hour, caffeine_target_total_mg, flask_count, flask_capacity_ml,
              bladder_ml)::text
   from public.nutrition_plans where outing_id = 'aaaaaaaa-0000-4000-8000-000000000921'),
  row(75.00::numeric(6,2), 100, 1, 600, 1500)::text,
  'OUT-N — cibles, caféine et contenants suivent le dernier réglage'
);

select throws_ok(
  $$ select public.save_outing_nutrition(
       'aaaaaaaa-0000-4000-8000-000000000921', 60, 500, 600, null, 50,
       '{}'::uuid[], 2, 50, null,
       'nutrition-1.1.0', 'nutrition-config-1.0.0', repeat('c', 64), '{}'::jsonb) $$,
  '23514',
  null,
  'OUT-N — une flasque hors des bornes est refusée'
);

-- ============================================================
-- 2. Les produits et la sortie d'un autre
-- ============================================================

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

insert into public.user_nutrition_products
  (id, user_id, custom_name, custom_category, custom_carbs_g)
values
  ('bbbbbbbb-0000-4000-8000-0000000009b1', '22222222-2222-4222-8222-222222222222',
   'Barre de B', 'bar', 30);

select throws_ok(
  $$ select public.save_outing_nutrition(
       'aaaaaaaa-0000-4000-8000-000000000921', 90, 800, 900, null, 50,
       '{}'::uuid[], 2, 500, null,
       'nutrition-1.1.0', 'nutrition-config-1.0.0', repeat('d', 64), '{}'::jsonb) $$,
  '42501',
  null,
  'OUT-N — un autre coureur ne règle pas la Nutrition de la sortie de A'
);

select is_empty(
  $$ select id from public.nutrition_plans
     where outing_id = 'aaaaaaaa-0000-4000-8000-000000000921' $$,
  'OUT-N — ni ne la lit'
);

select throws_ok(
  $$ select public.disable_outing_nutrition('aaaaaaaa-0000-4000-8000-000000000921') $$,
  '42501',
  null,
  'OUT-N — ni ne la désactive'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select public.save_outing_nutrition(
       'aaaaaaaa-0000-4000-8000-000000000921', 60, 500, 600, null, 50,
       array['bbbbbbbb-0000-4000-8000-0000000009b1']::uuid[], 2, 500, null,
       'nutrition-1.1.0', 'nutrition-config-1.0.0', repeat('e', 64), '{}'::jsonb) $$,
  '42501',
  null,
  'OUT-N — A ne choisit pas un produit de B'
);

-- ============================================================
-- 3. La course n'est pas touchée
-- ============================================================

select is(
  (select count(*)::int from public.nutrition_plans n
   join t_race_before b on b.id = n.id
   where (n.carbs_target_g_per_hour, n.selected_user_product_ids, n.updated_at)
         is distinct from (b.carbs_target_g_per_hour, b.selected_user_product_ids, b.updated_at)),
  0,
  'OUT-N — aucune stratégie de course n''a changé (N35)'
);

-- ============================================================
-- 4. Désactiver, exporter, supprimer
-- ============================================================

select public.disable_outing_nutrition('aaaaaaaa-0000-4000-8000-000000000921');

select is(
  (select row(enabled, carbs_target_g_per_hour)::text
   from public.nutrition_plans where outing_id = 'aaaaaaaa-0000-4000-8000-000000000921'),
  row(false, 75.00::numeric(6,2))::text,
  'OUT-N — désactiver garde les réglages, pour une réactivation'
);

select is(
  (select o -> 'nutrition' ->> 'carbs_target_g_per_hour'
   from jsonb_array_elements(public.export_my_data() -> 'outings') o
   where o ->> 'id' = 'aaaaaaaa-0000-4000-8000-000000000921'),
  '75.00',
  'OUT-N — l''export du coureur contient la Nutrition de sa sortie'
);

delete from public.outings where id = 'aaaaaaaa-0000-4000-8000-000000000921';

select is(
  (select count(*)::int from public.nutrition_plans
   where outing_id = 'aaaaaaaa-0000-4000-8000-000000000921'),
  0,
  'OUT-N — supprimer la sortie emporte sa Nutrition'
);

select * from finish();

rollback;
