-- PLUKA — La lecture du site après la création de la fiche
-- Référence : migration 0172 · SOURCES_EXTRACTION §11.2 (2026-12-17) · AGENTS §53, §91
--
-- 1. Une course dont la fiche existe se relit, même quand ses demandes ne
--    sont plus en attente ; sans fiche ni demande, rien.
-- 2. Le site officiel saisi sur l'événement sert quand rien d'autre n'en donne.
-- 3. La page d'un événement retrouve sa course demandée ; un autre événement
--    n'en a pas ; un coureur ne lit rien.

begin;

create extension if not exists pgtap;

select plan(9);

\ir _personas.psql

insert into public.events (id, organization_id, name, slug, status, official_website_url) values
  ('cccccccc-0172-4000-8000-000000000001', null, 'Trail Fiche 0172', 'trail-fiche-0172',
   'draft', 'https://fiche-0172.example/'),
  ('cccccccc-0172-4000-8000-000000000002', null, 'Trail Sans Lien 0172', 'trail-sans-lien-0172',
   'draft', null);

-- Une course demandée par son seul nom, sans site, dont la fiche existe.
insert into public.race_requests (id, user_id, requested_name)
values ('dddddddd-0172-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
        'Trail Fiche 0172');

insert into private.race_request_drafts (group_key, event_id, created_by)
values ('name:' || public.race_search_key('Trail Fiche 0172'),
        'cccccccc-0172-4000-8000-000000000001', '88888888-8888-4888-8888-888888888888');

-- Rattachée depuis : plus aucune demande en attente.
update public.race_requests set status = 'ready'
where id = 'dddddddd-0172-4000-8000-000000000001';

create temp table g (k text);
insert into g values ('name:' || public.race_search_key('Trail Fiche 0172'));
grant select on g to authenticated;

-- ============================================================
-- 1. La page de l'événement
-- ============================================================

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select is(
  public.admin_get_event_race_discovery('cccccccc-0172-4000-8000-000000000001') ->> 'groupKey',
  (select k from g),
  'AFTER-01 — la page de l''événement retrouve sa course demandée'
);

select is(
  public.admin_get_event_race_discovery('cccccccc-0172-4000-8000-000000000001') ->> 'knownSite',
  'https://fiche-0172.example/',
  'AFTER-02 — le site officiel de la fiche compte comme site connu'
);

select is(
  public.admin_get_event_race_discovery('cccccccc-0172-4000-8000-000000000002'),
  null,
  'AFTER-03 — un événement qui ne vient pas d''une course demandée n''a pas de lecture'
);

-- ============================================================
-- 2. Relire le site après la création de la fiche
-- ============================================================

select lives_ok(
  $$ select public.admin_launch_race_discovery((select k from g)) $$,
  'AFTER-04 — la fiche existe : la lecture se lance, même sans demande en attente'
);

select is(
  public.admin_get_event_race_discovery('cccccccc-0172-4000-8000-000000000001')
    -> 'discovery' ->> 'siteUrl',
  'https://fiche-0172.example/',
  'AFTER-05 — avec le site saisi sur la fiche de l''événement'
);

select is(
  public.admin_get_event_race_discovery('cccccccc-0172-4000-8000-000000000001')
    -> 'discovery' ->> 'status',
  'queued',
  'AFTER-06 — et la page de l''événement voit la lecture partir'
);

select throws_ok(
  $$ select public.admin_launch_race_discovery(
       'name:' || public.race_search_key('Course Inconnue 0172'), 'https://x.example/') $$,
  'P0002', null,
  'AFTER-07 — ni fiche ni demande : rien à lire'
);

reset role;
select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select public.admin_get_event_race_discovery('cccccccc-0172-4000-8000-000000000001') $$,
  '42501', null,
  'AFTER-08 — un coureur ne lit pas la course d''un événement'
);

reset role;
select pg_temp.act_as('33333333-3333-4333-8333-333333333333');

select throws_ok(
  $$ select public.admin_launch_race_discovery((select k from g)) $$,
  '42501', null,
  'AFTER-09 — un organisateur ne relance pas la lecture'
);

reset role;

select * from finish();

rollback;
