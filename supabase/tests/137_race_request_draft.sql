-- PLUKA — Fiche à valider d'une course demandée
-- Référence : migration 0168 · SOURCES_EXTRACTION §11.2 · AGENTS §53, §91
--
-- 1. Seul le pluka_admin crée la fiche d'une course demandée.
-- 2. La création classique part en brouillon, prend le pays du catalogue et
--    reste liée à la course ; une seconde fiche est refusée.
-- 3. Le coureur n'est pas prévenu : sa demande reste en attente.
-- 4. Le lien disparaît avec l'événement ; la table reste privée.

begin;

create extension if not exists pgtap;

select plan(13);

\ir _personas.psql

insert into public.race_catalogue_entries (id, name, city, country_code)
values ('cccccccc-0168-4000-8000-000000000001', 'Trail des Fiches 0168', 'Lyon', 'CH');

insert into public.race_requests (id, user_id, catalogue_entry_id, requested_name)
values ('dddddddd-0168-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
        'cccccccc-0168-4000-8000-000000000001', null);

create temp table draft_payload as
select jsonb_build_object(
  'event', jsonb_build_object(
    'name', 'Trail des Fiches 0168', 'slug', 'pgtap-0168-fiche',
    'organizationId', null, 'city', 'Lyon', 'officialWebsiteUrl', null),
  'edition', jsonb_build_object(
    'year', 2027, 'slug', '2027', 'startDate', '2027-06-12', 'endDate', null),
  'races', jsonb_build_array(jsonb_build_object(
    'name', 'Grand Trail', 'slug', 'grand-trail', 'distanceKm', 42,
    'elevationGainM', 2100, 'startDate', '2027-06-12', 'startTime', '06:30',
    'timezone', 'Europe/Paris'))
) as payload;

grant select on draft_payload to authenticated;

-- ============================================================
-- 1. Les droits
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select public.admin_create_event_for_race_request(
       'catalogue:cccccccc-0168-4000-8000-000000000001',
       (select payload from draft_payload)) $$,
  '42501', null,
  'DRAFT-01 — un coureur ne crée pas de fiche'
);

select throws_ok(
  $$ select * from private.race_request_drafts $$,
  '42501', null,
  'DRAFT-02 — la table des fiches liées reste privée'
);

reset role;
select pg_temp.act_as('77777777-7777-4777-8777-777777777777');

select throws_ok(
  $$ select public.admin_create_event_for_race_request(
       'catalogue:cccccccc-0168-4000-8000-000000000001',
       (select payload from draft_payload)) $$,
  '42501', null,
  'DRAFT-03 — une organisation ne crée pas de fiche'
);

reset role;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select throws_ok(
  $$ select public.admin_create_event_for_race_request(
       'autre:x', (select payload from draft_payload)) $$,
  '22023', null,
  'DRAFT-04 — un groupe mal formé est refusé'
);

select throws_ok(
  $$ select public.admin_create_event_for_race_request(
       'name:aucunedemande0168', (select payload from draft_payload)) $$,
  'P0002', null,
  'DRAFT-05 — sans demande en attente, pas de fiche'
);

-- ============================================================
-- 2. La création
-- ============================================================

create temp table created_event as
select public.admin_create_event_for_race_request(
  'catalogue:cccccccc-0168-4000-8000-000000000001',
  (select payload from draft_payload)) as id;

reset role;

select is(
  (select e.status::text from public.events e where e.id = (select id from created_event)),
  'draft',
  'DRAFT-06 — la fiche est créée en brouillon'
);

select is(
  (select e.country_code::text from public.events e where e.id = (select id from created_event)),
  'CH',
  'DRAFT-07 — le pays vient du catalogue'
);

select is(
  (select count(*)::integer from public.races r
   join public.editions ed on ed.id = r.edition_id
   where ed.event_id = (select id from created_event)),
  1,
  'DRAFT-08 — l''édition et l''épreuve sont créées par la création classique'
);

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select results_eq(
  $$ select draft_event_id, draft_event_name, draft_event_status
     from public.admin_list_race_requests()
     where group_key = 'catalogue:cccccccc-0168-4000-8000-000000000001' $$,
  $$ select (select id from created_event), 'Trail des Fiches 0168'::text, 'draft'::text $$,
  'DRAFT-09 — la file rend la fiche liée et son état'
);

select throws_ok(
  $$ select public.admin_create_event_for_race_request(
       'catalogue:cccccccc-0168-4000-8000-000000000001',
       (select payload from draft_payload)) $$,
  '55000', null,
  'DRAFT-10 — une course n''a qu''une fiche'
);

reset role;

select is(
  (select count(*)::integer from private.audit_logs
   where action = 'race_request.draft' and entity_id = (select id from created_event)),
  1,
  'DRAFT-11 — la création depuis la demande est journalisée'
);

-- ============================================================
-- 3. Le coureur n'est pas prévenu
-- ============================================================

select is(
  (select status::text from public.race_requests
   where id = 'dddddddd-0168-4000-8000-000000000001'),
  'pending',
  'DRAFT-12 — la demande reste en attente jusqu''au rattachement'
);

-- ============================================================
-- 4. Le lien suit l'événement
-- ============================================================

delete from public.events where id = (select id from created_event);

select is(
  (select count(*)::integer from private.race_request_drafts
   where group_key = 'catalogue:cccccccc-0168-4000-8000-000000000001'),
  0,
  'DRAFT-13 — supprimer l''événement retire le lien'
);

select * from finish();

rollback;
