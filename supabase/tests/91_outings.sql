-- PLUKA — Mes sorties : création, quota de sorties liées, modification, trace
-- Référence : migration 0120 · 00_PRODUCT_SPEC §19 · 03_PRIVACY_RLS §39, §87 ·
-- 04_ENTITLEMENTS §27 à §34 · ACCEPTANCE AC-OUT-04, AC-OUT-05
--
-- 1. Une sortie liée consomme une place du quota, une fois (rejeu compris) ;
--    la troisième est refusée ; supprimer une sortie ne rend pas sa place.
-- 2. Une sortie personnelle (sans droit compté) n'écrit rien au ledger.
-- 3. On ne lie pas une sortie à la participation d'un autre, ni avec le droit
--    d'un autre.
-- 4. L'écriture directe est fermée ; la modification passe par la fonction et
--    garde les points qui gardent leur identifiant.
-- 5. La trace ne se relit que par son propriétaire — jamais par
--    l'organisation, même pour une sortie liée à sa course.

begin;

create extension if not exists pgtap;

select plan(22);

\ir _personas.psql

insert into public.entitlements
  (id, kind, source, status, scope_type, user_id, participant_race_id)
values
  ('eeeeeeee-0000-4000-8000-000000000911', 'race_pass', 'checkout', 'active',
   'participant_race', '11111111-1111-4111-8111-111111111111',
   'aaaaaaaa-0000-4000-8000-000000000031');

-- ============================================================
-- 1. Sorties liées et quota
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

create temp table t_points on commit drop as
select '[
  {"name": "Départ", "pointType": "start", "distanceKm": 0, "plannedElapsedSeconds": 0},
  {"name": "Fontaine", "pointType": "water", "distanceKm": 6.2, "plannedElapsedSeconds": 2700},
  {"name": "Arrivée", "pointType": "finish", "distanceKm": 12.4, "plannedElapsedSeconds": 5400}
]'::jsonb as points;

grant select on t_points to authenticated;

select is(
  public.create_outing(
    '{"id": "aaaaaaaa-0000-4000-8000-000000000911", "name": "Reco du col",
      "linkedParticipantRaceId": "aaaaaaaa-0000-4000-8000-000000000031",
      "plannedDurationSeconds": 5400, "distanceKm": 12.4,
      "elevationGainM": 620, "elevationLossM": 610,
      "manualConditions": {"hot": true}}'::jsonb,
    'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.15 45.95 1400, 6.2 46.0 820)',
    (select points from t_points),
    '{"entitlementId": "eeeeeeee-0000-4000-8000-000000000911", "max": 2}'::jsonb
  ),
  'aaaaaaaa-0000-4000-8000-000000000911'::uuid,
  'OUT — une sortie liée se crée sous son identifiant'
);

select is(
  (select count(*)::int from public.entitlement_usage
   where usage_key = 'linked-outing:aaaaaaaa-0000-4000-8000-000000000911'),
  1,
  'OUT — la sortie liée consomme une place du quota (§33, §34)'
);

select is(
  (select count(*)::int from public.outing_waypoints
   where outing_id = 'aaaaaaaa-0000-4000-8000-000000000911'),
  3,
  'OUT — les points sont écrits avec la sortie, départ et arrivée compris'
);

-- Rejeu du même formulaire : ni seconde sortie, ni seconde place.
select is(
  public.create_outing(
    '{"id": "aaaaaaaa-0000-4000-8000-000000000911", "name": "Reco du col",
      "linkedParticipantRaceId": "aaaaaaaa-0000-4000-8000-000000000031",
      "plannedDurationSeconds": 5400}'::jsonb,
    'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.2 46.0 820)',
    (select points from t_points),
    '{"entitlementId": "eeeeeeee-0000-4000-8000-000000000911", "max": 2}'::jsonb
  ),
  'aaaaaaaa-0000-4000-8000-000000000911'::uuid,
  'OUT — un rejeu retrouve la sortie déjà créée (AGENTS §32)'
);

select is(
  (select count(*)::int from public.entitlement_usage
   where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'
     and capability = 'outing.create_linked'),
  1,
  'OUT — le rejeu ne consomme rien de plus'
);

select lives_ok(
  $$ select public.create_outing(
       '{"id": "aaaaaaaa-0000-4000-8000-000000000912", "name": "Sortie longue",
         "linkedParticipantRaceId": "aaaaaaaa-0000-4000-8000-000000000031",
         "plannedDurationSeconds": 10800}'::jsonb,
       'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.2 46.0 820)',
       (select points from t_points),
       '{"entitlementId": "eeeeeeee-0000-4000-8000-000000000911", "max": 2}'::jsonb) $$,
  'OUT — la deuxième sortie liée passe'
);

select throws_ok(
  $$ select public.create_outing(
       '{"id": "aaaaaaaa-0000-4000-8000-000000000913", "name": "Une de trop",
         "linkedParticipantRaceId": "aaaaaaaa-0000-4000-8000-000000000031",
         "plannedDurationSeconds": 3600}'::jsonb,
       'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.2 46.0 820)',
       (select points from t_points),
       '{"entitlementId": "eeeeeeee-0000-4000-8000-000000000911", "max": 2}'::jsonb) $$,
  '55000', 'QUOTA_EXCEEDED',
  'OUT — la troisième sortie liée est refusée (AC-OUT-04, E2E-C12)'
);

select lives_ok(
  $$ delete from public.outings where id = 'aaaaaaaa-0000-4000-8000-000000000912' $$,
  'OUT — le coureur supprime sa sortie'
);

select throws_ok(
  $$ select public.create_outing(
       '{"id": "aaaaaaaa-0000-4000-8000-000000000913", "name": "Une de trop",
         "linkedParticipantRaceId": "aaaaaaaa-0000-4000-8000-000000000031",
         "plannedDurationSeconds": 3600}'::jsonb,
       'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.2 46.0 820)',
       (select points from t_points),
       '{"entitlementId": "eeeeeeee-0000-4000-8000-000000000911", "max": 2}'::jsonb) $$,
  '55000', 'QUOTA_EXCEEDED',
  'OUT — supprimer une sortie ne rend pas sa place (AC-OUT-05, §32)'
);

-- ============================================================
-- 2. Sortie personnelle
-- ============================================================

select lives_ok(
  $$ select public.create_outing(
       '{"id": "aaaaaaaa-0000-4000-8000-000000000914", "name": "Monts du Lyonnais",
         "plannedDate": "2026-09-05", "plannedStartAt": "2026-09-05T05:30:00Z",
         "plannedDurationSeconds": 16800}'::jsonb,
       'SRID=4326;LINESTRING Z (4.6 45.7 700, 4.7 45.8 934)',
       (select points from t_points),
       null) $$,
  'OUT — une sortie personnelle se crée sans droit compté'
);

select is(
  (select count(*)::int from public.entitlement_usage
   where outing_id = 'aaaaaaaa-0000-4000-8000-000000000914'),
  0,
  'OUT — une sortie personnelle n''écrit rien au ledger (§29)'
);

select throws_ok(
  $$ select public.create_outing(
       '{"name": "Heure sans jour", "plannedStartAt": "2026-09-05T05:30:00Z",
         "plannedDurationSeconds": 3600}'::jsonb,
       'SRID=4326;LINESTRING Z (4.6 45.7 700, 4.7 45.8 934)',
       (select points from t_points),
       null) $$,
  '23514', null,
  'OUT — une heure de départ ne va pas sans jour'
);

-- ============================================================
-- 3. Participation et droit d'un autre
-- ============================================================

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select throws_ok(
  $$ select public.create_outing(
       '{"name": "Sur la course d''Alice",
         "linkedParticipantRaceId": "aaaaaaaa-0000-4000-8000-000000000031",
         "plannedDurationSeconds": 3600}'::jsonb,
       'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.2 46.0 820)',
       (select points from t_points),
       null) $$,
  '42501', null,
  'PRIVACY — Runner B ne lie pas une sortie à la participation de Runner A'
);

select throws_ok(
  $$ select public.create_outing(
       '{"id": "aaaaaaaa-0000-4000-8000-000000000911", "name": "Collision",
         "plannedDurationSeconds": 3600}'::jsonb,
       'SRID=4326;LINESTRING Z (6.1 45.9 800, 6.2 46.0 820)',
       (select points from t_points),
       null) $$,
  '42501', null,
  'PRIVACY — un identifiant de sortie d''autrui ne la rend pas'
);

select is(
  public.outing_track('aaaaaaaa-0000-4000-8000-000000000911'),
  null,
  'PRIVACY — Runner B ne relit pas la trace de Runner A (§87)'
);

-- ============================================================
-- 4. Écriture directe fermée, modification par la fonction
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ insert into public.outings (user_id, name)
     values ('11111111-1111-4111-8111-111111111111', 'En direct') $$,
  '42501', null,
  'OUT — une sortie ne se crée pas en direct : le quota passe par le serveur'
);

select throws_ok(
  $$ update public.outing_waypoints set name = 'Renommé'
     where outing_id = 'aaaaaaaa-0000-4000-8000-000000000911' $$,
  '42501', null,
  'OUT — les points ne s''écrivent pas en direct'
);

create temp table t_fontaine on commit drop as
select id from public.outing_waypoints
where outing_id = 'aaaaaaaa-0000-4000-8000-000000000911' and name = 'Fontaine';

grant select on t_fontaine to authenticated;

select lives_ok(
  format(
    $$ select public.update_outing(
         'aaaaaaaa-0000-4000-8000-000000000911',
         '{"name": "Reco du col (bis)", "plannedDate": "2026-09-06",
           "plannedDurationSeconds": 6000, "manualConditions": {"night": true}}'::jsonb,
         '[{"name": "Départ", "pointType": "start", "distanceKm": 0},
           {"name": "Ravito du lac", "pointType": "aid", "distanceKm": 3.1},
           {"id": "%s", "name": "Fontaine", "pointType": "water", "distanceKm": 6.2},
           {"name": "Arrivée", "pointType": "finish", "distanceKm": 12.4}]'::jsonb) $$,
    (select id from t_fontaine)
  ),
  'OUT — le propriétaire modifie sa sortie et ses points'
);

select is(
  (select sort_order::int from public.outing_waypoints where id = (select id from t_fontaine)),
  2,
  'OUT — un point qui garde son identifiant est mis à jour, pas recréé'
);

select is(
  (select planned_duration_seconds from public.outings
   where id = 'aaaaaaaa-0000-4000-8000-000000000911'),
  6000,
  'OUT — la durée prévue est modifiée'
);

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select throws_ok(
  $$ select public.update_outing(
       'aaaaaaaa-0000-4000-8000-000000000911',
       '{"name": "Volée", "plannedDurationSeconds": 60}'::jsonb, '[]'::jsonb) $$,
  '42501', null,
  'PRIVACY — Runner B ne modifie pas la sortie de Runner A'
);

-- ============================================================
-- 5. L'organisation ne voit rien
-- ============================================================

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');

select is(
  public.outing_track('aaaaaaaa-0000-4000-8000-000000000911'),
  null,
  'PRIVACY — l''owner de l''organisation ne relit pas une sortie liée à sa course (§39)'
);

select * from finish();
rollback;
