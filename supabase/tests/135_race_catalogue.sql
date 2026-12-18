-- PLUKA — Catalogue des courses et demandes des coureurs
-- Référence : migration 0166 · 00_PRODUCT_SPEC §4.2 · 03_PRIVACY_RLS §18.1 · AGENTS §53, §91
--
-- 1. La recherche ignore casse, accents, espaces et ponctuation ; elle garde
--    la RLS des événements.
-- 2. Le catalogue se lit connecté, ne s'écrit jamais par la table.
-- 3. Une demande appartient à son coureur : il la lit, personne d'autre.
-- 4. Les demandes passent par deux fonctions, sans doublon, sous un plafond.
-- 5. L'import et la liste sont réservés à l'administration ; l'import est
--    journalisé et ne duplique rien.

begin;

create extension if not exists pgtap;

select plan(22);

\ir _personas.psql

insert into public.race_catalogue_entries (id, name, city, country_code, usual_month, website_url)
values
  ('cccccccc-0000-4000-8000-000000000001', 'SaintéLyon', 'Lyon', 'FR', 12, 'https://www.saintelyon.com'),
  ('cccccccc-0000-4000-8000-000000000002', 'Ultra-Trail du Mont-Blanc', 'Chamonix', 'FR', 8, null),
  ('cccccccc-0000-4000-8000-000000000003', 'Trail de Test', null, 'FR', 6, null);

-- La base locale peut contenir le vrai catalogue (« ASICS SaintéLyon »…) :
-- les recherches ne regardent que les entrées de ce test.

-- La troisième a déjà sa fiche : elle ne sort plus du catalogue.
update public.race_catalogue_entries
set event_id = 'aaaaaaaa-0000-4000-8000-000000000011'
where id = 'cccccccc-0000-4000-8000-000000000003';

-- ============================================================
-- 1. Recherche
-- ============================================================

select is(public.race_search_key('Ultra-Trail du Mont-Blanc'), 'ultratraildumontblanc',
  'CAT-01 — la clé replie casse, accents, espaces et tirets');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is(
  (select array_agg(name) from public.search_race_catalogue('saintelyon', 50)
   where id in (
     'cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002',
     'cccccccc-0000-4000-8000-000000000003')),
  array['SaintéLyon'],
  'CAT-02 — « saintelyon » trouve « SaintéLyon »'
);

select is(
  (select array_agg(name) from public.search_race_catalogue('mont blanc', 50)
   where id in (
     'cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002',
     'cccccccc-0000-4000-8000-000000000003')),
  array['Ultra-Trail du Mont-Blanc'],
  'CAT-03 — « mont blanc » trouve « Mont-Blanc »'
);

select is_empty(
  $$ select 1 from public.search_race_catalogue('trail de test', 50)
     where id = 'cccccccc-0000-4000-8000-000000000003' $$,
  'CAT-04 — une course qui a sa fiche quitte le catalogue'
);

select is(
  (select array_agg(name) from public.search_events('TRAIL DE TÉST')),
  array['Trail de Test'],
  'CAT-05 — la recherche d''événements est repliée de la même façon'
);

select is_empty(
  $$ select 1 from public.search_events('confidentiel') $$,
  'CAT-06 — un événement en brouillon ne sort pas pour un coureur (RLS inchangée)'
);

select is_empty(
  $$ select 1 from public.search_race_catalogue('s') $$,
  'CAT-07 — moins de deux caractères : rien'
);

-- ============================================================
-- 2. Le catalogue ne s'écrit pas par la table
-- ============================================================

select throws_ok(
  $$ insert into public.race_catalogue_entries (name) values ('Course inventée') $$,
  '42501', null,
  'CAT-08 — un coureur n''ajoute rien au catalogue'
);

reset role;
select pg_temp.act_as_anon();

select throws_ok(
  $$ select * from public.search_race_catalogue('saintelyon') $$,
  '42501', null,
  'CAT-09 — sans compte, pas de catalogue'
);

reset role;

-- ============================================================
-- 3 et 4. Demandes
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is(public.request_catalogue_race('cccccccc-0000-4000-8000-000000000001'), 'requested',
  'CAT-10 — Runner A demande la SaintéLyon');

select is(public.request_catalogue_race('cccccccc-0000-4000-8000-000000000001'), 'requested',
  'CAT-11 — la redemander ne change rien…');

select is((select count(*)::integer from public.race_requests), 1,
  'CAT-12 — … une seule demande, lisible par son auteur');

select is(
  (select requested from public.search_race_catalogue('saintelyon', 50)
   where id = 'cccccccc-0000-4000-8000-000000000001'),
  true,
  'CAT-13 — la recherche dit qu''elle est déjà demandée'
);

select is(public.request_unlisted_race('Trail des Gones', 'https://gones.example', '2027-03-14'),
  'requested', 'CAT-14 — « Ma course n''est pas sur PLUKA »');

select is(
  (select requested_month from public.race_requests where requested_name = 'Trail des Gones'),
  '2027-03-01'::date,
  'CAT-15 — le mois seul est gardé'
);

select throws_ok(
  $$ select public.request_unlisted_race('Trail', 'javascript:alert(1)') $$,
  '22023', null,
  'CAT-16 — une adresse qui n''est pas un site est refusée'
);

-- Aucune policy d'écriture : la mise à jour ne touche aucune ligne.
update public.race_requests set status = 'ready';

select is(
  (select count(*)::integer from public.race_requests where status <> 'pending'),
  0,
  'CAT-17 — un coureur ne change pas l''état de sa demande'
);

-- Le plafond : huit de plus font dix en 24 h, la onzième est refusée.
select public.request_unlisted_race('Course ' || n) from generate_series(1, 8) n;

select is(public.request_unlisted_race('Course de trop'), 'limited',
  'CAT-18 — au-delà de dix demandes en 24 h : limited');

reset role;
select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select is_empty($$ select 1 from public.race_requests $$,
  'CAT-19 — Runner B ne voit aucune demande de Runner A');

reset role;

-- ============================================================
-- 5. Administration
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select * from public.admin_import_race_catalogue('[{"name": "Course pirate"}]'::jsonb) $$,
  '42501', null,
  'CAT-20 — un coureur n''importe rien'
);

reset role;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select results_eq(
  $$ select inserted, skipped from public.admin_import_race_catalogue(
       '[{"name": "Grand Raid", "countryCode": "re", "usualMonth": 10},
         {"name": "Saintelyon", "countryCode": "FR"}]'::jsonb, 'Liste principale') $$,
  $$ values (1, 1) $$,
  'CAT-21 — l''import ajoute la nouvelle course et laisse celle déjà connue'
);

reset role;

select is(
  (select count(*)::integer from private.audit_logs
   where action = 'race_catalogue.import'
     and actor_user_id = '88888888-8888-4888-8888-888888888888'),
  1,
  'CAT-22 — l''import est journalisé'
);

select * from finish();

rollback;
