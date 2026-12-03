-- PLUKA — Matériel d'une sortie
-- Référence : migration 0123 · 00_PRODUCT_SPEC §19.3 bis · 02_DATA_MODEL §14.3 ·
-- 03_PRIVACY_RLS §39
--
-- 1. Ajouter plusieurs pièces : décochées, sans doublon à la casse près, un
--    second envoi n'ajoute que les nouvelles.
-- 2. Un intitulé fait 1 à 120 caractères ; une sortie ne porte pas deux fois
--    la même pièce.
-- 3. La checklist d'un coureur reste la sienne : ni lue, ni écrite par un autre.

begin;

create extension if not exists pgtap;

select plan(13);

\ir _personas.psql

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select public.create_outing(
  '{"id": "bbbbbbbb-0000-4000-8000-0000000009f1", "name": "Reco du col",
    "plannedDurationSeconds": 7200, "distanceKm": 18}'::jsonb,
  'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.15 45.95 1100, 6.2 46.0 820)',
  '[
    {"name": "Départ", "pointType": "start", "distanceKm": 0, "plannedElapsedSeconds": 0},
    {"name": "Arrivée", "pointType": "finish", "distanceKm": 18, "plannedElapsedSeconds": 7200}
  ]'::jsonb,
  null
);

-- ============================================================
-- 1. Ajouter plusieurs pièces
-- ============================================================

select is(
  public.add_outing_equipment('bbbbbbbb-0000-4000-8000-0000000009f1',
    array['Coupe-vent', '  coupe-vent ', 'Bâtons', '   ', null, repeat('x', 121)]),
  2,
  'OUT-EQ — deux pièces ajoutées : le doublon, le vide et le trop long sont écartés'
);

select is(
  public.add_outing_equipment('bbbbbbbb-0000-4000-8000-0000000009f1',
    array['Bâtons', 'COUPE-VENT', 'Frontale']),
  1,
  'OUT-EQ — un second envoi n''ajoute que la pièce nouvelle'
);

select results_eq(
  $$ select custom_label || ' ' || status::text from public.outing_equipment
     where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f1' order by custom_label $$,
  $$ values ('Bâtons planned'), ('Coupe-vent planned'), ('Frontale planned') $$,
  'OUT-EQ — les pièces arrivent décochées, avec leur intitulé nettoyé'
);

-- ============================================================
-- 2. Contraintes
-- ============================================================

select throws_ok(
  $$ insert into public.outing_equipment (outing_id, custom_label)
     values ('bbbbbbbb-0000-4000-8000-0000000009f1', ' frontale') $$,
  '23505', null,
  'OUT-EQ — une sortie ne porte pas deux fois la même pièce'
);

select throws_ok(
  $$ insert into public.outing_equipment (outing_id, custom_label)
     values ('bbbbbbbb-0000-4000-8000-0000000009f1', '  ') $$,
  '23514', null,
  'OUT-EQ — un intitulé vide est refusé'
);

select throws_ok(
  $$ insert into public.outing_equipment (outing_id, custom_label)
     values ('bbbbbbbb-0000-4000-8000-0000000009f1', repeat('x', 121)) $$,
  '23514', null,
  'OUT-EQ — un intitulé de plus de 120 caractères est refusé'
);

update public.outing_equipment set status = 'packed'
 where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f1' and custom_label = 'Frontale';

select is(
  (select status::text from public.outing_equipment
   where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f1' and custom_label = 'Frontale'),
  'packed',
  'OUT-EQ — A coche sa frontale'
);

-- ============================================================
-- 3. Un autre coureur
-- ============================================================

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select throws_ok(
  $$ select public.add_outing_equipment('bbbbbbbb-0000-4000-8000-0000000009f1', array['Gants']) $$,
  '42501', 'sortie introuvable',
  'OUT-EQ — B n''ajoute rien à la sortie de A'
);

select is(
  (select count(*) from public.outing_equipment
   where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f1'),
  0::bigint,
  'OUT-EQ — B ne lit pas la checklist de A'
);

update public.outing_equipment set status = 'planned'
 where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f1';
delete from public.outing_equipment
 where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f1';

select throws_ok(
  $$ insert into public.outing_equipment (outing_id, custom_label)
     values ('bbbbbbbb-0000-4000-8000-0000000009f1', 'Gants') $$,
  '42501', null,
  'OUT-EQ — B n''écrit pas dans la checklist de A'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select results_eq(
  $$ select custom_label || ' ' || status::text from public.outing_equipment
     where outing_id = 'bbbbbbbb-0000-4000-8000-0000000009f1' order by custom_label $$,
  $$ values ('Bâtons planned'), ('Coupe-vent planned'), ('Frontale packed') $$,
  'OUT-EQ — ni la mise à jour ni le retrait de B n''ont touché la checklist de A'
);

select is(
  public.add_outing_equipment('bbbbbbbb-0000-4000-8000-0000000009f1', array[]::text[]),
  0,
  'OUT-EQ — une liste vide n''ajoute rien'
);

select ok(
  not has_function_privilege('anon', 'public.add_outing_equipment(uuid, text[])', 'execute'),
  'OUT-EQ — fermé aux anonymes'
);

select * from finish();
rollback;
