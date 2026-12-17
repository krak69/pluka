-- PLUKA — Remettre en revue une proposition écartée
-- Référence : migrations 0170, 0171 · SOURCES_EXTRACTION §31, §38, §40 · AGENTS §53, §91
--
-- 1. Une proposition supprimée reste lisible par qui voit la revue, avec le
--    motif ; une autre organisation n'en voit rien.
-- 2. Seul un éditeur de l'organisation ou un administrateur PLUKA la remet en
--    revue ; seule une proposition écartée se remet en revue.
-- 3. Face à une valeur publiée différente, elle revient en contradiction :
--    la publier exige encore la confirmation du remplacement.
-- 4. Chaque remise en revue est journalisée.

begin;

create extension if not exists pgtap;

select plan(19);

\ir _personas.psql

insert into private.extraction_runs
  (id, source_snapshot_id, run_type, status, provider, model,
   engine_version, schema_version, prompt_version)
values
  ('eeeeeeee-0170-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000092',
   'fact_extract', 'completed', 'fournisseur-test', 'modele-test',
   'sources-v1.0.0', 'extractor-1.0.0', 'extract-facts-1.0.0');

insert into private.source_blocks
  (id, source_snapshot_id, extraction_run_id, block_index, section_path, heading,
   block_type, content, locator, content_hash)
values
  ('eeeeeeee-0170-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000092',
   'eeeeeeee-0170-4000-8000-000000000001', 0, '["Règlement"]'::jsonb, 'Règlement',
   'paragraph', 'Les bâtons sont autorisés.', '{"cssSelector": "p"}'::jsonb, repeat('c', 64));

-- 01 : aucune valeur publiée. 02 : contredit la veste publiée.
-- 03 : la même valeur que la veste publiée. 04 : encore ouverte.
insert into private.fact_candidates
  (id, extraction_run_id, race_id, category, fact_key, value_text,
   confidence_label, status, origin)
values
  ('eeeeeeee-0170-4000-8000-000000000011', 'eeeeeeee-0170-4000-8000-000000000001',
   'aaaaaaaa-0000-4000-8000-000000000013', 'rules', 'rules/reouverture-0170',
   'Bâtons autorisés', 'high', 'needs_review', 'ai'),
  ('eeeeeeee-0170-4000-8000-000000000012', 'eeeeeeee-0170-4000-8000-000000000001',
   'aaaaaaaa-0000-4000-8000-000000000013', 'equipment', 'veste-impermeable',
   'Veste coupe-vent 0170', 'high', 'needs_review', 'ai'),
  ('eeeeeeee-0170-4000-8000-000000000013', 'eeeeeeee-0170-4000-8000-000000000001',
   'aaaaaaaa-0000-4000-8000-000000000013', 'equipment', 'veste-impermeable',
   'Veste imperméable à coutures étanchées', 'high', 'needs_review', 'ai'),
  ('eeeeeeee-0170-4000-8000-000000000014', 'eeeeeeee-0170-4000-8000-000000000001',
   'aaaaaaaa-0000-4000-8000-000000000013', 'rules', 'rules/ouverte-0170',
   'Encore ouverte', 'high', 'needs_review', 'ai');

insert into private.fact_candidate_evidence (candidate_id, source_block_id, excerpt, is_primary)
values
  ('eeeeeeee-0170-4000-8000-000000000011', 'eeeeeeee-0170-4000-8000-000000000002',
   'Les bâtons sont autorisés.', true),
  ('eeeeeeee-0170-4000-8000-000000000012', 'eeeeeeee-0170-4000-8000-000000000002',
   'Veste coupe-vent obligatoire.', true),
  ('eeeeeeee-0170-4000-8000-000000000013', 'eeeeeeee-0170-4000-8000-000000000002',
   'Veste imperméable à coutures étanchées.', true);

create temp table reopen_ids (id uuid);
insert into reopen_ids values
  ('eeeeeeee-0170-4000-8000-000000000011'),
  ('eeeeeeee-0170-4000-8000-000000000012'),
  ('eeeeeeee-0170-4000-8000-000000000013');
grant select on reopen_ids to authenticated, anon;

-- ============================================================
-- 1. Écarter, puis retrouver
-- ============================================================

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');

select public.decide_fact_candidate(id, '55555555-5555-4555-8555-555555555555', 'reject',
                                    'cliqué par erreur')
from reopen_ids;

select is(
  (select count(*)::integer from public.list_discarded_fact_candidates(
     'aaaaaaaa-0000-4000-8000-000000000013')
   where candidate_id in (select id from reopen_ids)),
  3,
  'REOPEN-01 — les propositions supprimées se retrouvent'
);

select is(
  (select discard_note from public.list_discarded_fact_candidates(
     'aaaaaaaa-0000-4000-8000-000000000013')
   where candidate_id = 'eeeeeeee-0170-4000-8000-000000000011'),
  'cliqué par erreur',
  'REOPEN-02 — avec le motif donné en les écartant'
);

select is(
  (select excerpt from public.list_discarded_fact_candidates(
     'aaaaaaaa-0000-4000-8000-000000000013')
   where candidate_id = 'eeeeeeee-0170-4000-8000-000000000011'),
  'Les bâtons sont autorisés.',
  'REOPEN-03 — et leur preuve'
);

reset role;
select pg_temp.act_as('66666666-6666-4666-8666-666666666666');

select is(
  (select count(*)::integer from public.list_discarded_fact_candidates(
     'aaaaaaaa-0000-4000-8000-000000000013')
   where candidate_id in (select id from reopen_ids)),
  3,
  'REOPEN-04 — un lecteur de l''organisation les voit, comme la revue'
);

select throws_ok(
  $$ select public.reopen_fact_candidate('eeeeeeee-0170-4000-8000-000000000011') $$,
  '42501', null,
  'REOPEN-05 — un lecteur ne les remet pas en revue'
);

reset role;
select pg_temp.act_as('77777777-7777-4777-8777-777777777777');

select is(
  (select count(*)::integer from public.list_discarded_fact_candidates(
     'aaaaaaaa-0000-4000-8000-000000000013')),
  0,
  'REOPEN-06 — une autre organisation n''en voit rien'
);

select throws_ok(
  $$ select public.reopen_fact_candidate('eeeeeeee-0170-4000-8000-000000000011') $$,
  '42501', null,
  'REOPEN-07 — ni ne les remet en revue'
);

reset role;
select pg_temp.act_as_anon();

select throws_ok(
  $$ select * from public.list_discarded_fact_candidates('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'REOPEN-08 — fermé aux visiteurs anonymes'
);

-- ============================================================
-- 2. Remettre en revue
-- ============================================================

reset role;
select pg_temp.act_as('55555555-5555-4555-8555-555555555555');

-- 0171 : la décision ordinaire ne rouvre pas une proposition écartée — elle
-- contournerait le conflit que le rejet a clos.
select throws_ok(
  $$ select public.decide_fact_candidate('eeeeeeee-0170-4000-8000-000000000012',
       '55555555-5555-4555-8555-555555555555', 'needs_review') $$,
  '55000', null,
  'REOPEN-18 — « à revoir » ne rouvre pas une proposition supprimée'
);

select throws_ok(
  $$ select public.decide_fact_candidate('eeeeeeee-0170-4000-8000-000000000012',
       '55555555-5555-4555-8555-555555555555', 'mark_duplicate') $$,
  '55000', null,
  'REOPEN-19 — une proposition écartée ne se redécide pas'
);

select is(
  public.reopen_fact_candidate('eeeeeeee-0170-4000-8000-000000000011', 'erreur de clic'),
  'needs_review',
  'REOPEN-09 — sans valeur publiée, elle revient « à revoir »'
);

select is(
  (select count(*)::integer from public.list_fact_candidates_for_review(
     'aaaaaaaa-0000-4000-8000-000000000013')
   where candidate_id = 'eeeeeeee-0170-4000-8000-000000000011'),
  1,
  'REOPEN-10 — elle est de retour dans la revue, et plus parmi les écartées'
);

select throws_ok(
  $$ select public.reopen_fact_candidate('eeeeeeee-0170-4000-8000-000000000011') $$,
  '55000', null,
  'REOPEN-11 — une proposition déjà en revue ne se rouvre pas'
);

select throws_ok(
  $$ select public.reopen_fact_candidate('eeeeeeee-0170-4000-8000-000000000014') $$,
  '55000', null,
  'REOPEN-12 — ni une proposition jamais écartée'
);

select is(
  public.reopen_fact_candidate('eeeeeeee-0170-4000-8000-000000000013'),
  'needs_review',
  'REOPEN-13 — la même valeur que la version publiée ne contredit rien'
);

reset role;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select is(
  public.reopen_fact_candidate('eeeeeeee-0170-4000-8000-000000000012'),
  'conflict',
  'REOPEN-14 — face à une autre valeur publiée, elle revient en contradiction'
);

select throws_ok(
  $$ select * from public.publish_fact_candidate(
       'eeeeeeee-0170-4000-8000-000000000012', '88888888-8888-4888-8888-888888888888',
       'pluka_validated') $$,
  '55000', null,
  'REOPEN-15 — la publier exige encore la confirmation du remplacement'
);

reset role;

-- ============================================================
-- 3. Le journal
-- ============================================================

select is(
  (select count(*)::integer from private.fact_publication_acts
   where action = 'reopen' and candidate_id in (select id from reopen_ids)),
  3,
  'REOPEN-16 — chaque remise en revue est un acte de revue'
);

select is(
  (select count(*)::integer from private.audit_logs
   where action = 'fact.reopen' and entity_id in (select id from reopen_ids)),
  3,
  'REOPEN-17 — et une ligne du journal d''audit'
);

select * from finish();

rollback;
