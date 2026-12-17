-- PLUKA — Supprimer un événement en brouillon
-- Référence : migration 0173 · 02_DATA_MODEL §6.1 · SOURCES_EXTRACTION §9 · AGENTS §53, §91
--
-- 1. Seul un administrateur PLUKA efface ; un coureur, un organisateur non.
-- 2. Seul un brouillon jamais publié, maintenu par PLUKA, sans donnée de
--    coureur ni d'organisateur s'efface.
-- 3. Le geste emporte éditions, épreuves, sources, snapshots et preuves, retire
--    le lien de fiche d'une course demandée, et se journalise.
-- 4. Hors de ce geste, un snapshot reste immuable.

begin;

create extension if not exists pgtap;

select plan(16);

\ir _personas.psql

-- 01 : le brouillon à effacer. 02 : un brouillon avec un participant.
-- 03 : un brouillon déjà publié une fois.
insert into public.events (id, organization_id, name, slug, status) values
  ('cccccccc-0173-4000-8000-000000000001', null, 'Brouillon 0173', 'brouillon-0173', 'draft'),
  ('cccccccc-0173-4000-8000-000000000002', null, 'Inscrits 0173', 'inscrits-0173', 'draft'),
  ('cccccccc-0173-4000-8000-000000000003', null, 'Republie 0173', 'republie-0173', 'draft');

insert into public.editions (id, event_id, year, slug, start_date, status) values
  ('cccccccc-0173-4000-8000-000000000011', 'cccccccc-0173-4000-8000-000000000001',
   2027, 'brouillon-0173-2027', '2027-06-20', 'draft'),
  ('cccccccc-0173-4000-8000-000000000012', 'cccccccc-0173-4000-8000-000000000002',
   2027, 'inscrits-0173-2027', '2027-06-20', 'draft');

insert into public.races
  (id, edition_id, name, slug, distance_km, start_datetime, timezone, status, public_visibility)
values
  ('cccccccc-0173-4000-8000-000000000021', 'cccccccc-0173-4000-8000-000000000011',
   '42K', '42k', 42, '2027-06-20T05:00:00Z', 'Europe/Paris', 'draft', 'public'),
  ('cccccccc-0173-4000-8000-000000000022', 'cccccccc-0173-4000-8000-000000000012',
   '20K', '20k', 20, '2027-06-20T07:00:00Z', 'Europe/Paris', 'draft', 'public');

insert into public.participant_races (race_id, user_id, status) values
  ('cccccccc-0173-4000-8000-000000000022', '22222222-2222-4222-8222-222222222222', 'active');

-- Une fois publié, revenu en brouillon : le journal s'en souvient.
update public.events set status = 'published' where id = 'cccccccc-0173-4000-8000-000000000003';
update public.events set status = 'draft' where id = 'cccccccc-0173-4000-8000-000000000003';

-- Une source lue, son snapshot, un bloc, une proposition et sa preuve.
insert into public.sources (id, edition_id, organization_id, source_type, title, url) values
  ('cccccccc-0173-4000-8000-000000000031', 'cccccccc-0173-4000-8000-000000000011', null,
   'url', 'Site officiel 0173', 'https://brouillon-0173.example/');

insert into public.source_snapshots (id, source_id, version_number, content_hash) values
  ('cccccccc-0173-4000-8000-000000000032', 'cccccccc-0173-4000-8000-000000000031',
   1, repeat('d', 64));

insert into private.extraction_runs
  (id, source_snapshot_id, run_type, status, provider, model,
   engine_version, schema_version, prompt_version)
values
  ('cccccccc-0173-4000-8000-000000000033', 'cccccccc-0173-4000-8000-000000000032',
   'fact_extract', 'completed', 'fournisseur-test', 'modele-test',
   'sources-v1.0.0', 'extractor-1.0.0', 'extract-facts-1.0.0');

insert into private.source_blocks
  (id, source_snapshot_id, extraction_run_id, block_index, section_path, heading,
   block_type, content, locator, content_hash)
values
  ('cccccccc-0173-4000-8000-000000000034', 'cccccccc-0173-4000-8000-000000000032',
   'cccccccc-0173-4000-8000-000000000033', 0, '["Épreuves"]'::jsonb, 'Épreuves',
   'paragraph', 'Départ du 42K à 7h.', '{"cssSelector": "p"}'::jsonb, repeat('e', 64));

insert into private.fact_candidates
  (id, extraction_run_id, race_id, category, fact_key, value_text,
   confidence_label, status, origin)
values
  ('cccccccc-0173-4000-8000-000000000035', 'cccccccc-0173-4000-8000-000000000033',
   'cccccccc-0173-4000-8000-000000000021', 'rules', 'rules/depart-0173',
   'Départ à 7h', 'high', 'needs_review', 'ai');

insert into private.fact_candidate_evidence (candidate_id, source_block_id, excerpt, is_primary)
values ('cccccccc-0173-4000-8000-000000000035', 'cccccccc-0173-4000-8000-000000000034',
        'Départ du 42K à 7h.', true);

-- La fiche d'une course demandée, encore en attente.
insert into public.race_requests (id, user_id, requested_name)
values ('dddddddd-0173-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
        'Brouillon 0173');

insert into private.race_request_drafts (group_key, event_id, created_by)
values ('name:' || public.race_search_key('Brouillon 0173'),
        'cccccccc-0173-4000-8000-000000000001', '88888888-8888-4888-8888-888888888888');

-- ============================================================
-- 1. Qui peut effacer
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select public.admin_delete_draft_event('cccccccc-0173-4000-8000-000000000001') $$,
  '42501', null,
  'DRAFT-DEL-01 — un coureur n''efface pas un événement'
);

reset role;
select pg_temp.act_as('33333333-3333-4333-8333-333333333333');

select throws_ok(
  $$ select public.admin_delete_draft_event('cccccccc-0173-4000-8000-000000000001') $$,
  '42501', null,
  'DRAFT-DEL-02 — un organisateur n''efface pas un événement'
);

-- ============================================================
-- 2. Ce qui peut s'effacer
-- ============================================================

reset role;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select throws_ok(
  $$ select public.admin_delete_draft_event('aaaaaaaa-0000-4000-8000-000000000011') $$,
  '55000', null,
  'DRAFT-DEL-03 — un événement publié ne s''efface pas : il s''archive'
);

select throws_ok(
  $$ select public.admin_delete_draft_event('aaaaaaaa-0000-4000-8000-000000000015') $$,
  '55000', null,
  'DRAFT-DEL-04 — un brouillon d''organisation reste à l''organisation'
);

select throws_ok(
  $$ select public.admin_delete_draft_event('cccccccc-0173-4000-8000-000000000003') $$,
  '55000', null,
  'DRAFT-DEL-05 — un brouillon déjà publié une fois ne s''efface pas'
);

select throws_ok(
  $$ select public.admin_delete_draft_event('cccccccc-0173-4000-8000-000000000002') $$,
  '55000', null,
  'DRAFT-DEL-06 — un brouillon qui a des participants ne s''efface pas'
);

select throws_ok(
  $$ select public.admin_delete_draft_event('cccccccc-0173-4000-8000-0000000000ff') $$,
  'P0002', null,
  'DRAFT-DEL-07 — un événement inconnu : introuvable'
);

-- ============================================================
-- 3. Le geste
-- ============================================================

select is(
  public.admin_delete_draft_event('cccccccc-0173-4000-8000-000000000001'),
  '{"name": "Brouillon 0173", "slug": "brouillon-0173", "editions": 1, "races": 1, "sources": 1}'::jsonb,
  'DRAFT-DEL-08 — le brouillon s''efface et dit ce qu''il emporte'
);

reset role;

select is(
  (select count(*)::int from public.events where id = 'cccccccc-0173-4000-8000-000000000001'),
  0, 'DRAFT-DEL-09 — l''événement n''existe plus'
);

select is(
  (select count(*)::int from public.races where id = 'cccccccc-0173-4000-8000-000000000021'),
  0, 'DRAFT-DEL-10 — ses épreuves non plus'
);

select is(
  (select count(*)::int from public.source_snapshots
   where id = 'cccccccc-0173-4000-8000-000000000032'),
  0, 'DRAFT-DEL-11 — ses snapshots sont effacés avec ses sources'
);

select is(
  (select count(*)::int from private.fact_candidates
   where id = 'cccccccc-0173-4000-8000-000000000035'),
  0, 'DRAFT-DEL-12 — ses propositions et leurs preuves aussi'
);

select is(
  (select count(*)::int from private.race_request_drafts
   where event_id = 'cccccccc-0173-4000-8000-000000000001'),
  0, 'DRAFT-DEL-13 — la course demandée perd son lien de fiche'
);

select is(
  (select status from public.race_requests where id = 'dddddddd-0173-4000-8000-000000000001'),
  'pending', 'DRAFT-DEL-14 — et sa demande reste à préparer'
);

select is(
  (select before_data ->> 'name' from private.audit_logs
   where action = 'event.delete_draft' and entity_id = 'cccccccc-0173-4000-8000-000000000001'),
  'Brouillon 0173', 'DRAFT-DEL-15 — le geste est journalisé avec le nom de l''événement'
);

-- ============================================================
-- 4. Hors du geste, un snapshot reste immuable
-- ============================================================

select set_config('pluka.deleting_draft_event', 'aaaaaaaa-0000-4000-8000-000000000011', true);

select throws_ok(
  $$ delete from public.source_snapshots where id = 'aaaaaaaa-0000-4000-8000-000000000092' $$,
  'P0001', 'source_snapshots are immutable',
  'DRAFT-DEL-16 — le réglage seul n''ouvre pas le snapshot d''un événement publié'
);

select * from finish();

rollback;
