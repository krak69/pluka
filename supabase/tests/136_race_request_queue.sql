-- PLUKA — File des courses demandées et avis « ta fiche est prête »
-- Référence : migration 0167 · 00_PRODUCT_SPEC §4.2 · 03_PRIVACY_RLS §18.1 · AGENTS §53, §91
--
-- 1. La file regroupe les demandes par course, sans nom de coureur.
-- 2. Seul le pluka_admin lit la file, rattache ou refuse.
-- 3. Rattacher exige un événement publié, passe les demandes `ready`, relie
--    l'entrée du catalogue et met un avis par coureur dans l'outbox.
-- 4. Le worker réclame l'avis une fois ; une demande revenue en arrière
--    l'annule.

begin;

create extension if not exists pgtap;

select plan(19);

\ir _personas.psql

insert into public.race_catalogue_entries (id, name, country_code)
values ('cccccccc-0000-4000-8000-000000000001', 'SaintéLyon', 'FR');

insert into public.race_requests (id, user_id, catalogue_entry_id, requested_name, created_at)
values
  ('dddddddd-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   'cccccccc-0000-4000-8000-000000000001', null, now() - interval '2 days'),
  ('dddddddd-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222',
   'cccccccc-0000-4000-8000-000000000001', null, now() - interval '1 day'),
  ('dddddddd-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111',
   null, 'Trail des Gônes', now() - interval '3 days'),
  ('dddddddd-0000-4000-8000-000000000004', '22222222-2222-4222-8222-222222222222',
   null, 'trail des gones', now());

-- ============================================================
-- 1 et 2. La file
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select * from public.admin_list_race_requests() $$,
  '42501', null,
  'QUEUE-01 — un coureur ne lit pas la file'
);

select throws_ok(
  $$ select public.admin_decline_race_requests('name:traildesgones') $$,
  '42501', null,
  'QUEUE-02 — un coureur ne refuse rien'
);

select throws_ok(
  $$ select public.admin_resolve_race_requests(
       'catalogue:cccccccc-0000-4000-8000-000000000001',
       'aaaaaaaa-0000-4000-8000-000000000011') $$,
  '42501', null,
  'QUEUE-03 — un coureur ne rattache rien'
);

reset role;
select pg_temp.act_as('77777777-7777-4777-8777-777777777777');

select throws_ok(
  $$ select * from public.admin_list_race_requests() $$,
  '42501', null,
  'QUEUE-04 — une organisation ne lit pas la file'
);

reset role;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select results_eq(
  $$ select name, requests::integer from public.admin_list_race_requests()
     where group_key in ('catalogue:cccccccc-0000-4000-8000-000000000001', 'name:traildesgones')
     order by name $$,
  $$ values ('SaintéLyon', 2), ('Trail des Gônes', 2) $$,
  'QUEUE-05 — deux groupes : la course du catalogue et le nom saisi, replié'
);

select is(
  (select array(select unnest(p.proargnames) intersect select unnest(array['user_id', 'email', 'first_name', 'recipient_email']))
   from pg_proc p where p.proname = 'admin_list_race_requests'),
  '{}'::text[],
  'QUEUE-06 — la file ne rend ni compte, ni e-mail, ni prénom'
);

-- ============================================================
-- 3. Rattacher
-- ============================================================

select throws_ok(
  $$ select public.admin_resolve_race_requests(
       'catalogue:cccccccc-0000-4000-8000-000000000001',
       'aaaaaaaa-0000-4000-8000-000000000015') $$,
  '55000', null,
  'QUEUE-07 — un événement en brouillon ne se rattache pas'
);

select is(
  public.admin_resolve_race_requests(
    'catalogue:cccccccc-0000-4000-8000-000000000001',
    'aaaaaaaa-0000-4000-8000-000000000011'),
  2,
  'QUEUE-08 — les deux demandes de la SaintéLyon sont rattachées'
);

select throws_ok(
  $$ select public.admin_resolve_race_requests(
       'catalogue:cccccccc-0000-4000-8000-000000000001',
       'aaaaaaaa-0000-4000-8000-000000000011') $$,
  'P0002', null,
  'QUEUE-09 — rattacher deux fois ne refait rien'
);

select is(public.admin_decline_race_requests('name:traildesgones'), 2,
  'QUEUE-10 — refuser les deux demandes du Trail des Gônes');

reset role;

select is(
  (select event_id from public.race_catalogue_entries
   where id = 'cccccccc-0000-4000-8000-000000000001'),
  'aaaaaaaa-0000-4000-8000-000000000011'::uuid,
  'QUEUE-11 — l''entrée du catalogue est reliée à sa fiche'
);

select results_eq(
  $$ select status, count(*)::integer from public.race_requests
     where id::text like 'dddddddd-%' group by status order by status $$,
  $$ values ('declined', 2), ('ready', 2) $$,
  'QUEUE-12 — deux prêtes, deux refusées'
);

select is(
  (select count(*)::integer from private.outbox_events
   where event_type = 'email.race_request_ready'
     and aggregate_id::text like 'dddddddd-%'),
  2,
  'QUEUE-13 — un avis par coureur dans l''outbox, aucun pour un refus'
);

select is(
  (select count(*)::integer from private.audit_logs
   where action in ('race_request.resolve', 'race_request.decline')
     and actor_user_id = '88888888-8888-4888-8888-888888888888'),
  2,
  'QUEUE-14 — rattacher et refuser sont journalisés'
);

-- ============================================================
-- 4. L'envoi
-- ============================================================

select results_eq(
  $$ select sendable, race_name, event_name, attempt
     from public.worker_claim_race_request_notice(
       (select n.id from private.race_request_notices n
        where n.race_request_id = 'dddddddd-0000-4000-8000-000000000001')) $$,
  $$ values (true, 'SaintéLyon'::text, 'Trail de Test'::text, 1) $$,
  'QUEUE-15 — le worker lit la course et l''événement au moment d''envoyer'
);

select public.worker_complete_race_request_notice(
  (select n.id from private.race_request_notices n
   where n.race_request_id = 'dddddddd-0000-4000-8000-000000000001'));

select is(
  (select sendable from public.worker_claim_race_request_notice(
     (select n.id from private.race_request_notices n
      where n.race_request_id = 'dddddddd-0000-4000-8000-000000000001'))),
  false,
  'QUEUE-16 — un avis envoyé ne repart pas'
);

-- Une demande remise en attente avant l'envoi : l'avis s'annule.
update public.race_requests set status = 'pending'
where id = 'dddddddd-0000-4000-8000-000000000002';

select is(
  (select sendable from public.worker_claim_race_request_notice(
     (select n.id from private.race_request_notices n
      where n.race_request_id = 'dddddddd-0000-4000-8000-000000000002'))),
  false,
  'QUEUE-17 — une demande revenue en arrière n''est pas annoncée'
);

select is(
  (select status from private.race_request_notices
   where race_request_id = 'dddddddd-0000-4000-8000-000000000002'),
  'cancelled',
  'QUEUE-18 — et son avis est annulé'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select * from public.worker_claim_race_request_notice(gen_random_uuid()) $$,
  '42501', null,
  'QUEUE-19 — un coureur n''appelle pas le worker'
);

reset role;

select * from finish();

rollback;
