-- PLUKA — Pagination de la Banque Nutrition et du journal dans l'admin
-- Référence : migration 0160 · migrations 0028, 0035, 0039
--
-- 1. La Banque Nutrition se lit page par page : deux pages consécutives ne se
--    recouvrent pas et, mises bout à bout, rendent toutes les fiches.
-- 2. Le journal se lit page par page et se filtre par famille d'action.
-- 3. Les gardes ne bougent pas : coureur refusé partout, Support lit le
--    journal mais pas la Banque.

begin;

create extension if not exists pgtap;

select plan(11);

\ir _personas.psql

delete from private.audit_logs;
delete from public.user_nutrition_products;
delete from public.race_aid_station_items;
delete from public.nutrition_products;

update public.users set platform_role = 'pluka_admin', staff_role = 'support'
where id = '99999999-9999-4999-8999-999999999999';

-- Cinq fiches validées de même marque et même nom, variantes distinctes.
insert into public.nutrition_products (category, brand, name, variant, status)
select 'gel', 'Marque', 'Gel', 'V' || n, 'validated' from generate_series(1, 5) n;
insert into public.nutrition_products (category, brand, name, variant, status)
values ('bar', 'Autre', 'Barre', null, 'draft');

insert into private.audit_logs (action, entity_table)
select a, 't' from unnest(array[
  'fact.publish', 'fact.reject', 'nutrition_product.validate', 'user.search', 'fact.revise'
]) a;

-- ============================================================
-- 1. Banque Nutrition
-- ============================================================

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select is(
  (select count(*) from public.admin_list_nutrition_products('validated', 2, null, 0)),
  2::bigint,
  'PAGE-01 — une page rend au plus la limite demandee'
);

select is(
  (select count(*) from public.admin_list_nutrition_products('validated', 2, null, 4)),
  1::bigint,
  'PAGE-02 — la derniere page rend le reste'
);

select is(
  (select count(distinct product_id) from (
     select product_id from public.admin_list_nutrition_products('validated', 2, null, 0)
     union all
     select product_id from public.admin_list_nutrition_products('validated', 2, null, 2)
     union all
     select product_id from public.admin_list_nutrition_products('validated', 2, null, 4)
   ) pages),
  5::bigint,
  'PAGE-03 — bout a bout, les pages rendent chaque fiche une fois'
);

select is(
  (select count(*) from public.admin_list_nutrition_products(null, 200, 'barre')),
  1::bigint,
  'PAGE-04 — l''appel a trois arguments reste valide'
);

-- ============================================================
-- 2. Journal
-- ============================================================

select is(
  (select array_agg(action order by entry_id desc) from public.admin_list_audit(2, 0)),
  array['fact.revise', 'user.search'],
  'PAGE-05 — la premiere page du journal commence par la plus recente'
);

select is(
  (select array_agg(action order by entry_id desc) from public.admin_list_audit(2, 2)),
  array['nutrition_product.validate', 'fact.reject'],
  'PAGE-06 — la page suivante continue sans recouvrement'
);

select is(
  (select array_agg(action order by entry_id desc) from public.admin_list_audit(50, 0, array['fact'])),
  array['fact.revise', 'fact.reject', 'fact.publish'],
  'PAGE-07 — le filtre par famille ne garde que ses actions'
);

select is(
  (select count(*) from public.admin_list_audit(50, 0, array['fact', 'user'])),
  4::bigint,
  'PAGE-08 — plusieurs familles se cumulent'
);

reset role;

-- ============================================================
-- 3. Gardes
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select * from public.admin_list_audit(10, 0, null) $$,
  '42501', null, 'PAGE-09 — coureur : le journal est refuse');
reset role;

select pg_temp.act_as('99999999-9999-4999-8999-999999999999');
select lives_ok(
  $$ select * from public.admin_list_audit(10, 10, array['fact']) $$,
  'PAGE-10 — support : le journal pagine reste lisible');
select throws_ok(
  $$ select * from public.admin_list_nutrition_products(null, 10, null, 10) $$,
  '42501', null, 'PAGE-11 — support : la Banque reste hors de sa liste de lectures');
reset role;

select * from finish();
rollback;
