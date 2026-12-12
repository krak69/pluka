-- PLUKA — La valeur publiée d'un fait chiffré, en regard d'un candidat
-- Référence : SOURCES_EXTRACTION §30 et §40 · ACCEPTANCE_CRITERIA E2E-S02 · migration 0148
--
-- Une distance publiée n'a pas de texte : elle vit dans `value_number` et
-- `unit`. Avant 0148, la revue rendait la contradiction « 33 km » sans les
-- « 31 km » qu'elle contredit. La suite vérifie que la valeur et son unité
-- arrivent, et que la lecture reste fermée à une autre organisation.

begin;

create extension if not exists pgtap;

select plan(4);

\ir _personas.psql

-- La distance publiée : 31 km, sans texte.
insert into public.race_facts (id, race_id, category, fact_key) values
  ('ffffffff-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000013',
   'course', 'course/distance');

insert into public.race_fact_versions
  (id, fact_id, version_number, value_number, unit, workflow_status, published_at,
   published_by_user_id)
values
  ('ffffffff-0000-4000-8000-000000000002', 'ffffffff-0000-4000-8000-000000000001',
   1, 31, 'km', 'published', now(), '55555555-5555-4555-8555-555555555555');

update public.race_facts
set current_version_id = 'ffffffff-0000-4000-8000-000000000002'
where id = 'ffffffff-0000-4000-8000-000000000001';

-- Un document qui dit 33 km.
insert into private.extraction_runs
  (id, source_snapshot_id, run_type, status, provider, model,
   engine_version, schema_version, prompt_version)
values
  ('ffffffff-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000092',
   'fact_extract', 'completed', 'deterministe', 'aucun',
   'sources-v1.0.0', 'extractor-1.1.0', 'extract-facts-1.1.0');

insert into private.source_blocks
  (id, source_snapshot_id, extraction_run_id, block_index, section_path, heading,
   block_type, content, locator, content_hash)
values
  ('ffffffff-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000092',
   'ffffffff-0000-4000-8000-000000000003', 0, '["Guide", "Parcours"]'::jsonb,
   'Parcours', 'paragraph', 'Le parcours mesure 33 km.',
   '{"page": 1}'::jsonb, repeat('d', 64));

select private.record_fact_candidates(
  'ffffffff-0000-4000-8000-000000000003',
  'ffffffff-0000-4000-8000-000000000003',
  'aaaaaaaa-0000-4000-8000-000000000092',
  jsonb_build_array(jsonb_build_object(
    'factType', 'course', 'factKey', 'course/distance', 'valueNumber', 33, 'unit', 'km',
    'confidence', 'high', 'origin', 'deterministic', 'reviewState', 'detected', 'notes', null,
    'evidence', jsonb_build_array(jsonb_build_object(
      'blockIndex', 0, 'chunkIndex', null, 'isPrimary', true,
      'excerpt', 'parcours mesure 33 km')))));

-- L'éditeur d'Org A lit la revue de sa course.
select pg_temp.act_as('55555555-5555-4555-8555-555555555555');

select is(
  (select status from public.list_fact_candidates_for_review('aaaaaaaa-0000-4000-8000-000000000013')
   where fact_key = 'course/distance'),
  'conflict',
  'RPN-01 — 33 km contre 31 km publiés : une contradiction'
);

select is(
  (select published_value_number::text || ' ' || published_unit
   from public.list_fact_candidates_for_review('aaaaaaaa-0000-4000-8000-000000000013')
   where fact_key = 'course/distance'),
  '31 km',
  'RPN-02 — la valeur chiffrée publiée et son unité arrivent en regard'
);

select ok(
  (select published_value_text is null
   from public.list_fact_candidates_for_review('aaaaaaaa-0000-4000-8000-000000000013')
   where fact_key = 'course/distance'),
  'RPN-03 — aucun texte n''est fabriqué pour un fait chiffré'
);

reset role;

-- Org B ne lit rien de la revue d'Org A.
select pg_temp.act_as('77777777-7777-4777-8777-777777777777');

select is_empty(
  $$ select * from public.list_fact_candidates_for_review('aaaaaaaa-0000-4000-8000-000000000013') $$,
  'RPN-04 — une autre organisation ne lit pas la revue'
);

reset role;

select * from finish();

rollback;
