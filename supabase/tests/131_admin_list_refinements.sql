-- PLUKA — Listes de l'admin : type de fiche, auteur du journal
-- Référence : migration 0162 · migration 0160
--
-- 1. Le filtre rend les seules fiches du type demandé, croisé avec le statut
--    et la recherche.
-- 2. Sans filtre, la liste est inchangée ; les appels à 2, 3 et 4 arguments
--    restent valides.
-- 3. La garde ne bouge pas : un coureur est refusé.
-- 4. Le journal rend le nom de l'auteur, nul s'il n'en a pas.

begin;

create extension if not exists pgtap;

select plan(8);

\ir _personas.psql

delete from public.user_nutrition_products;
delete from public.race_aid_station_items;
delete from public.nutrition_products;

insert into public.nutrition_products (category, brand, name, variant, status) values
  ('gel', 'Marque', 'Gel', 'Citron', 'validated'),
  ('gel', 'Marque', 'Gel', 'Cola', 'draft'),
  ('bar', 'Marque', 'Barre', null, 'validated'),
  ('drink', 'Autre', 'Boisson', null, 'validated');

delete from private.audit_logs;
update public.users set first_name = 'Alix', last_name = 'Martin'
where id = '88888888-8888-4888-8888-888888888888';
update public.users set first_name = null, last_name = null
where id = '11111111-1111-4111-8111-111111111111';
insert into private.audit_logs (action, entity_table, actor_user_id) values
  ('fact.publish', 't', '88888888-8888-4888-8888-888888888888'),
  ('user.read', 't', '11111111-1111-4111-8111-111111111111');

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select is(
  (select count(*) from public.admin_list_nutrition_products(null, 200, null, 0, 'gel')),
  2::bigint,
  'CATEGORY-01 — le filtre rend les seules fiches du type, tous statuts'
);

select is(
  (select count(*) from public.admin_list_nutrition_products('validated', 200, null, 0, 'gel')),
  1::bigint,
  'CATEGORY-02 — le filtre se croise avec le statut'
);

select is(
  (select count(*) from public.admin_list_nutrition_products(null, 200, 'marque', 0, 'bar')),
  1::bigint,
  'CATEGORY-03 — le filtre se croise avec la recherche'
);

select is(
  (select count(*) from public.admin_list_nutrition_products(null, 200, null, 0, null)),
  4::bigint,
  'CATEGORY-04 — sans filtre, toutes les fiches'
);

select is(
  (select count(*) from public.admin_list_nutrition_products('validated', 200)),
  3::bigint,
  'CATEGORY-05 — l''appel a deux arguments reste valide'
);

select is(
  (select actor_name from public.admin_list_audit(50, 0) where action = 'fact.publish'),
  'Alix Martin',
  'AUTHOR-01 — le journal rend prenom et nom de l''auteur'
);

select is(
  (select actor_name from public.admin_list_audit(50, 0) where action = 'user.read'),
  null,
  'AUTHOR-02 — sans nom, l''auteur reste nul : l''adresse prend le relais'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select * from public.admin_list_nutrition_products(null, 10, null, 0, 'gel') $$,
  '42501', null,
  'CATEGORY-06 — un coureur est refuse'
);

select * from finish();
rollback;
