-- PLUKA — Découverte assistée d'une course demandée
-- Référence : migration 0169 · SOURCES_EXTRACTION §11.2 · AGENTS §53, §91
--
-- 1. La première demande d'une course qui a un site lance une découverte ;
--    la deuxième ne relance rien ; sans site, rien ne part.
-- 2. Au plus 20 découvertes automatiques par jour ; au-delà, elles attendent
--    et partent dans la limite du jour.
-- 3. Le worker réclame une fois, ne reçoit que le site et le nom de la course,
--    range la proposition ; un coureur ne touche à rien de tout cela.
-- 4. L'administrateur lit la proposition, relance ou donne un site ; c'est
--    journalisé.

begin;

create extension if not exists pgtap;

select plan(24);

\ir _personas.psql

insert into public.race_catalogue_entries (id, name, country_code, website_url) values
  ('cccccccc-0169-4000-8000-000000000001', 'Trail Découverte 0169', 'FR', 'https://trail-0169.example/'),
  ('cccccccc-0169-4000-8000-000000000002', 'Trail Plafond 0169', 'FR', 'https://plafond-0169.example/');

-- ============================================================
-- 1. Le déclenchement
-- ============================================================

insert into public.race_requests (id, user_id, catalogue_entry_id)
values ('dddddddd-0169-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
        'cccccccc-0169-4000-8000-000000000001');

select is(
  (select status from private.race_request_discoveries
   where group_key = 'catalogue:cccccccc-0169-4000-8000-000000000001'),
  'queued',
  'DISC-01 — la première demande d''une course avec site lance la lecture'
);

select is(
  (select count(*)::integer from private.outbox_events o
   join private.race_request_discoveries d on d.id = o.aggregate_id
   where d.group_key = 'catalogue:cccccccc-0169-4000-8000-000000000001'
     and o.event_type = 'source.propose'),
  1,
  'DISC-02 — un message source.propose part par l''outbox'
);

insert into public.race_requests (id, user_id, catalogue_entry_id)
values ('dddddddd-0169-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222',
        'cccccccc-0169-4000-8000-000000000001');

select is(
  (select count(*)::integer from private.race_request_discoveries
   where group_key = 'catalogue:cccccccc-0169-4000-8000-000000000001'),
  1,
  'DISC-03 — une deuxième demande ne relance rien'
);

insert into public.race_requests (id, user_id, requested_name)
values ('dddddddd-0169-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111',
        'Trail Sans Site 0169');

select is(
  (select count(*)::integer from private.race_request_discoveries
   where group_key = 'name:' || public.race_search_key('Trail Sans Site 0169')),
  0,
  'DISC-04 — sans site, la découverte attend l''administrateur'
);

-- ============================================================
-- 2. Le plafond du jour
-- ============================================================

-- Vingt lectures automatiques déjà parties aujourd'hui.
insert into private.race_request_discoveries (group_key, site_url, status, proposal, queued_at)
select 'name:plafondzero169' || n::text, 'https://fill.example/', 'done', '{}'::jsonb, now()
from generate_series(1, 20) n;

select is(private.race_discovery_daily_left(), 0, 'DISC-05 — le plafond de 20 est atteint');

insert into public.race_requests (id, user_id, catalogue_entry_id)
values ('dddddddd-0169-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111',
        'cccccccc-0169-4000-8000-000000000002');

select is(
  (select status from private.race_request_discoveries
   where group_key = 'catalogue:cccccccc-0169-4000-8000-000000000002'),
  'deferred',
  'DISC-06 — au-delà du plafond, la lecture attend'
);

select private.release_deferred_race_discoveries();

select is(
  (select status from private.race_request_discoveries
   where group_key = 'catalogue:cccccccc-0169-4000-8000-000000000002'),
  'deferred',
  'DISC-07 — la relance horaire respecte le plafond'
);

-- Le jour suivant : les lectures d'hier ne comptent plus.
update private.race_request_discoveries
set queued_at = now() - interval '2 days'
where group_key like 'name:plafondzero169%';

select private.release_deferred_race_discoveries();

select is(
  (select status from private.race_request_discoveries
   where group_key = 'catalogue:cccccccc-0169-4000-8000-000000000002'),
  'queued',
  'DISC-08 — le lendemain, la lecture reportée part'
);

select ok(
  exists (select 1 from cron.job where jobname = 'pluka-race-discoveries-release'),
  'DISC-09 — la relance des lectures reportées est planifiée'
);

-- ============================================================
-- 3. Le worker
-- ============================================================

create temp table discovery_one as
select id from private.race_request_discoveries
where group_key = 'catalogue:cccccccc-0169-4000-8000-000000000001';

grant select on discovery_one to authenticated;

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select public.worker_begin_race_discovery((select id from discovery_one)) $$,
  '42501', null,
  'DISC-10 — un coureur ne réclame pas une découverte'
);

select throws_ok(
  $$ select * from private.race_request_discoveries $$,
  '42501', null,
  'DISC-11 — la table des découvertes reste privée'
);

reset role;

select is(
  public.worker_begin_race_discovery((select id from discovery_one)),
  jsonb_build_object('siteUrl', 'https://trail-0169.example/', 'raceName', 'Trail Découverte 0169'),
  'DISC-12 — le worker ne reçoit que le site et le nom de la course'
);

select public.worker_complete_race_discovery(
  (select id from discovery_one),
  jsonb_build_object('version', 'race-proposal-1.0.0', 'races', '[]'::jsonb),
  'modele-test', 'race-proposal-1.0.0#abc', repeat('a', 64), 3::smallint
);

select is(
  (select status from private.race_request_discoveries where id = (select id from discovery_one)),
  'done',
  'DISC-13 — la proposition est rangée'
);

select is(
  public.worker_begin_race_discovery((select id from discovery_one)),
  null,
  'DISC-14 — une découverte faite ne se réclame plus'
);

-- ============================================================
-- 4. L'administration
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select public.admin_get_race_discovery('catalogue:cccccccc-0169-4000-8000-000000000001') $$,
  '42501', null,
  'DISC-15 — un coureur ne lit pas la proposition'
);

select throws_ok(
  $$ select public.admin_launch_race_discovery('catalogue:cccccccc-0169-4000-8000-000000000001') $$,
  '42501', null,
  'DISC-16 — un coureur ne relance rien'
);

reset role;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select is(
  public.admin_get_race_discovery('catalogue:cccccccc-0169-4000-8000-000000000001') ->> 'model',
  'modele-test',
  'DISC-17 — l''administrateur lit la proposition et son modèle'
);

select is(
  (select discovery_status from public.admin_list_race_requests()
   where group_key = 'catalogue:cccccccc-0169-4000-8000-000000000001'),
  'done',
  'DISC-18 — la file rend l''état de la lecture'
);

select throws_ok(
  $$ select public.admin_launch_race_discovery('catalogue:cccccccc-0169-4000-8000-000000000002') $$,
  '55000', null,
  'DISC-19 — une lecture déjà en file ne se relance pas'
);

select throws_ok(
  $$ select public.admin_launch_race_discovery(
       'name:' || public.race_search_key('Trail Sans Site 0169')) $$,
  '55000', null,
  'DISC-20 — sans site connu, il faut le donner'
);

select throws_ok(
  $$ select public.admin_launch_race_discovery(
       'name:' || public.race_search_key('Trail Sans Site 0169'), 'ftp://x') $$,
  '22023', null,
  'DISC-21 — une adresse qui n''est pas http(s) est refusée'
);

select lives_ok(
  $$ select public.admin_launch_race_discovery(
       'name:' || public.race_search_key('Trail Sans Site 0169'), 'https://sans-site-0169.example/') $$,
  'DISC-22 — l''administrateur donne le site, la lecture part'
);

select public.admin_launch_race_discovery('catalogue:cccccccc-0169-4000-8000-000000000001');

reset role;

select results_eq(
  $$ select status from private.race_request_discoveries
     where group_key = 'catalogue:cccccccc-0169-4000-8000-000000000001'
     order by status $$,
  $$ values ('queued'), ('superseded') $$,
  'DISC-23 — relire le site remplace la proposition précédente'
);

select is(
  (select count(*)::integer from private.audit_logs
   where action = 'race_request.discover'
     and actor_user_id = '88888888-8888-4888-8888-888888888888'
     and after_data ->> 'group' in (
       'catalogue:cccccccc-0169-4000-8000-000000000001',
       'name:' || public.race_search_key('Trail Sans Site 0169'))),
  2,
  'DISC-24 — chaque lancement à la main est journalisé'
);

select * from finish();

rollback;
