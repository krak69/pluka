-- PLUKA — Reprendre le parcours d'une épreuve depuis l'édition précédente
-- Référence : migration 0158 · 05_ROUTES_FLOWS §12.1

begin;

create extension if not exists pgtap;

select plan(14);

\ir _personas.psql

-- Un événement d'Org A : l'édition 2026 a un parcours : trois points, une barrière,
-- un ravitaillement garni. L'édition 2027 a la même épreuve, vide.
insert into public.events (id, organization_id, name, slug, status) values
  ('cccccccc-0000-4000-8000-000000000011', 'aaaaaaaa-0000-4000-8000-000000000001',
   'Trail Repris', 'trail-repris', 'published');
insert into public.editions (id, event_id, year, slug, start_date, status) values
  ('cccccccc-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000011',
   2026, '2026', '2026-06-20', 'published');
insert into public.races
  (id, edition_id, name, slug, distance_km, start_datetime, timezone, status, public_visibility)
values
  ('cccccccc-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000002',
   '80K', '80k', 80, '2026-06-20T04:00:00Z', 'Europe/Paris', 'published', 'public');

insert into public.race_waypoints
  (id, race_id, name, waypoint_type, distance_km, latitude, longitude, altitude_m, sort_order,
   drop_bag_allowed, assistance_allowed)
values
  ('dddddddd-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003',
   'Départ', 'start', 0, 45.1, 6.1, 1000, 1, false, false),
  ('dddddddd-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000003',
   'Col', 'aid_station', 40, 45.2, 6.2, 2100, 2, true, true),
  ('dddddddd-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000003',
   'Arrivée', 'finish', 80, 45.3, 6.3, 1000, 3, false, false);

-- 14 h à Paris, heure d'été.
insert into public.race_cutoffs (race_id, race_waypoint_id, cutoff_datetime, cutoff_type)
values ('cccccccc-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000002',
        '2026-06-20T12:00:00Z', 'hard');

insert into public.race_aid_station_items (race_waypoint_id, label, kind, sort_order)
values ('dddddddd-0000-4000-8000-000000000002', 'Soupe', 'soup', 1),
       ('dddddddd-0000-4000-8000-000000000002', 'Eau', 'water', 0);

-- L'édition suivante, un an et un jour plus tard.
insert into public.editions (id, event_id, year, slug, start_date, status) values
  ('cccccccc-0000-4000-8000-000000000012', 'cccccccc-0000-4000-8000-000000000011',
   2027, '2027', '2027-06-21', 'draft');
insert into public.races
  (id, edition_id, name, slug, distance_km, start_datetime, timezone, status, public_visibility)
values
  ('cccccccc-0000-4000-8000-000000000013', 'cccccccc-0000-4000-8000-000000000012',
   '80K', '80k', 80, '2027-06-21T04:00:00Z', 'Europe/Paris', 'draft', 'public'),
  ('cccccccc-0000-4000-8000-000000000014', 'cccccccc-0000-4000-8000-000000000012',
   'Nouvelle', 'nouvelle', 10, '2027-06-21T08:00:00Z', 'Europe/Paris', 'draft', 'public');

-- ============================================================
-- 1. Qui reprend
-- ============================================================

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select throws_ok(
  $$ select public.copy_previous_race_course('cccccccc-0000-4000-8000-000000000013') $$,
  '42501', null, 'COPY-01 — un lecteur ne reprend pas un parcours');
reset role;

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select * from public.previous_race_course('cccccccc-0000-4000-8000-000000000013') $$,
  '42501', null, 'COPY-02 — une autre organisation ne voit même pas qu''il y en a un');
reset role;

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select private.previous_edition_race('cccccccc-0000-4000-8000-000000000013') $$,
  '42501', null, 'COPY-03 — la recherche de l''épreuve source reste côté serveur');

-- ============================================================
-- 2. Ce qui est proposé
-- ============================================================

select results_eq(
  $$ select source_year, waypoint_count from public.previous_race_course('cccccccc-0000-4000-8000-000000000013') $$,
  $$ values (2026, 3) $$,
  'COPY-04 — l''éditeur voit l''année et le nombre de points à reprendre');
select is_empty(
  $$ select 1 from public.previous_race_course('cccccccc-0000-4000-8000-000000000014') $$,
  'COPY-05 — une épreuve nouvelle n''a rien à reprendre');

-- ============================================================
-- 3. Reprendre
-- ============================================================

select is(
  public.copy_previous_race_course('cccccccc-0000-4000-8000-000000000013'), 3,
  'COPY-06 — l''éditeur reprend les trois points');
reset role;

select results_eq(
  $$ select name, distance_km, latitude, altitude_m, drop_bag_allowed, assistance_allowed
     from public.race_waypoints where race_id = 'cccccccc-0000-4000-8000-000000000013'
     order by sort_order $$,
  $$ values ('Départ'::text, 0::numeric(7,2), 45.1::numeric(9,6), 1000, false, false),
            ('Col', 40, 45.2, 2100, true, true),
            ('Arrivée', 80, 45.3, 1000, false, false) $$,
  'COPY-07 — noms, kilomètres, position, altitude, drop bag et assistance suivent');
select is(
  (select c.cutoff_datetime from public.race_cutoffs c
   where c.race_id = 'cccccccc-0000-4000-8000-000000000013'),
  '2027-06-21T12:00:00Z'::timestamptz,
  'COPY-08 — la barrière reste à 14 h, décalée à la nouvelle date');
select is(
  (select count(*)::integer from public.race_segments s
   where s.race_id = 'cccccccc-0000-4000-8000-000000000013'),
  2, 'COPY-09 — les tronçons naissent comme pour une saisie à la main');
select results_eq(
  $$ select i.label, i.kind from public.race_aid_station_items i
     join public.race_waypoints w on w.id = i.race_waypoint_id
     where w.race_id = 'cccccccc-0000-4000-8000-000000000013' order by i.sort_order $$,
  $$ values ('Eau'::text, 'water'::text), ('Soupe', 'soup') $$,
  'COPY-10 — le contenu du ravitaillement suit, dans son ordre');
select is_empty(
  $$ select 1 from public.race_waypoints w
     where w.race_id = 'cccccccc-0000-4000-8000-000000000013' and w.fact_id is not null $$,
  'COPY-11 — aucune information officielle ne suit : elles se revalident');
select is(
  (select (after_data ->> 'waypoints')::integer from private.audit_logs
   where action = 'race.course_copy' and entity_id = 'cccccccc-0000-4000-8000-000000000013'),
  3, 'COPY-12 — la reprise est au journal');

-- ============================================================
-- 4. Rien ne s'écrase
-- ============================================================

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select public.copy_previous_race_course('cccccccc-0000-4000-8000-000000000013') $$,
  '55000', null, 'COPY-13 — une épreuve qui a déjà son parcours refuse la reprise');
select is_empty(
  $$ select 1 from public.previous_race_course('cccccccc-0000-4000-8000-000000000013') $$,
  'COPY-14 — et ne la propose plus');
reset role;

select * from finish();
rollback;
