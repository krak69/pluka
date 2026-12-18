-- PLUKA — Préparer une fiche depuis le catalogue
-- Référence : migration 0174 · SOURCES_EXTRACTION §11.2 (2026-12-18) · AGENTS §53, §91
--
-- 1. Une course du catalogue sans fiche se lit et se prépare sans demande ;
--    une course qui a sa fiche, ou un nom sans demande, ne se prépare pas.
-- 2. La liste du catalogue suit la préparation : lecture, brouillon, une entrée.
-- 3. Publiée, la fiche se relie à sa course du catalogue ; un lien existant
--    n'est pas remplacé.
-- 4. Ni un coureur ni un organisateur ne préparent une fiche.

begin;

create extension if not exists pgtap;

select plan(14);

\ir _personas.psql

insert into public.events (id, organization_id, name, slug, status) values
  ('cccccccc-0174-4000-8000-0000000000e1', null, 'Fiche Existante 0174', 'fiche-existante-0174',
   'published');

insert into public.race_catalogue_entries (id, name, city, country_code, website_url, event_id)
values
  ('cccccccc-0174-4000-8000-000000000001', 'Trail Préparé 0174', 'Annecy', 'FR',
   'https://prepare-0174.example/', null),
  ('cccccccc-0174-4000-8000-000000000002', 'Trail Publié 0174', null, 'FR',
   'https://publie-0174.example/', 'cccccccc-0174-4000-8000-0000000000e1'),
  ('cccccccc-0174-4000-8000-000000000003', 'Trail Sans Site 0174', null, 'IT', null, null);

create temp table draft_payload as
select jsonb_build_object(
  'event', jsonb_build_object(
    'name', 'Trail Préparé 0174', 'slug', 'pgtap-0174-prepare',
    'organizationId', null, 'city', 'Annecy', 'officialWebsiteUrl', null),
  'edition', jsonb_build_object(
    'year', 2027, 'slug', '2027', 'startDate', '2027-06-12', 'endDate', null),
  'races', jsonb_build_array(jsonb_build_object(
    'name', 'Grand Trail', 'slug', 'grand-trail', 'distanceKm', 42,
    'elevationGainM', 2100, 'startDate', '2027-06-12', 'startTime', '06:30',
    'timezone', 'Europe/Paris'))
) as payload;

create temp table created (id uuid);
grant select on draft_payload to authenticated;
grant select, insert on created to authenticated;

-- ============================================================
-- 1. Lire le site et créer la fiche sans demande
-- ============================================================

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select lives_ok(
  $$ select public.admin_launch_race_discovery('catalogue:cccccccc-0174-4000-8000-000000000001') $$,
  'PREP-01 — une course du catalogue sans fiche se lit sans demande'
);

select is(
  (select discovery_status from public.admin_list_race_catalogue(
     null, 10, 'cccccccc-0174-4000-8000-000000000001')),
  'queued',
  'PREP-02 — la liste du catalogue voit la lecture partir'
);

select is(
  (select count(*)::integer from public.admin_list_race_catalogue(
     null, 10, 'cccccccc-0174-4000-8000-000000000001')),
  1,
  'PREP-03 — la liste lit une seule entrée'
);

select throws_ok(
  $$ select public.admin_launch_race_discovery('catalogue:cccccccc-0174-4000-8000-000000000002') $$,
  'P0002', null,
  'PREP-04 — une course qui a déjà sa fiche publiée ne se prépare plus'
);

select throws_ok(
  $$ select public.admin_launch_race_discovery('catalogue:cccccccc-0174-4000-8000-000000000003') $$,
  '55000', null,
  'PREP-05 — sans site, rien à lire'
);

select throws_ok(
  $$ select public.admin_launch_race_discovery(
       'name:' || public.race_search_key('Nom Sans Demande 0174'), 'https://x.example/') $$,
  'P0002', null,
  'PREP-06 — une course saisie sans demande ne se prépare pas'
);

insert into created
select public.admin_create_event_for_race_request(
  'catalogue:cccccccc-0174-4000-8000-000000000001', (select payload from draft_payload));

select is(
  (select draft_event_id from public.admin_list_race_catalogue(
     null, 10, 'cccccccc-0174-4000-8000-000000000001')),
  (select id from created),
  'PREP-07 — la fiche en brouillon se crée sans demande et la ligne la montre'
);

select throws_ok(
  $$ select public.admin_create_event_for_race_request(
       'catalogue:cccccccc-0174-4000-8000-000000000001', (select payload from draft_payload)) $$,
  '55000', null,
  'PREP-08 — une seule fiche par course'
);

select throws_ok(
  $$ select public.admin_create_event_for_race_request(
       'catalogue:cccccccc-0174-4000-8000-000000000002', (select payload from draft_payload)) $$,
  'P0002', null,
  'PREP-09 — pas de fiche pour une course déjà reliée à un événement'
);

reset role;

select is(
  (select country_code::text from public.events where id = (select id from created)),
  'FR',
  'PREP-10 — le pays vient du catalogue'
);

-- ============================================================
-- 2. Publiée, la fiche se relie au catalogue
-- ============================================================

select is(
  (select event_id from public.race_catalogue_entries
   where id = 'cccccccc-0174-4000-8000-000000000001'),
  null,
  'PREP-11 — en brouillon, la course reste sans fiche pour le coureur'
);

update public.events set status = 'published' where id = (select id from created);

select is(
  (select event_id from public.race_catalogue_entries
   where id = 'cccccccc-0174-4000-8000-000000000001'),
  (select id from created),
  'PREP-12 — publiée, la fiche se relie à sa course du catalogue'
);

-- ============================================================
-- 3. Les droits
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select public.admin_launch_race_discovery('catalogue:cccccccc-0174-4000-8000-000000000003',
       'https://sans-site-0174.example/') $$,
  '42501', null,
  'PREP-13 — un coureur ne prépare pas de fiche'
);

reset role;
select pg_temp.act_as('33333333-3333-4333-8333-333333333333');

select throws_ok(
  $$ select * from public.admin_list_race_catalogue(null, 10, null) $$,
  '42501', null,
  'PREP-14 — un organisateur ne lit pas le catalogue d''administration'
);

reset role;

select * from finish();

rollback;
