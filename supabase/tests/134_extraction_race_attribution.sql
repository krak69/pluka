-- PLUKA — Information extraite rattachée à son épreuve
-- Référence : migration 0165 · SOURCES_EXTRACTION §27.1 · AGENTS §13, §25
--
-- 1. Le worker lit les épreuves d'une source selon la règle de portée de
--    l'écriture ; ni anon ni authenticated n'y ont accès.
-- 2. Un candidat qui nomme exactement une course de la portée n'est écrit que
--    pour elle ; sans nom, ou avec un nom inconnu, il vaut pour toutes.
-- 3. Un nom ne fait jamais sortir un candidat de la portée de sa source.

begin;

create extension if not exists pgtap;

select plan(10);

\ir _personas.psql

-- ============================================================
-- 1. Les épreuves d'une source
-- ============================================================

select is(
  (select array_agg(race_name order by race_name)
   from public.worker_read_source_races('aaaaaaaa-0000-4000-8000-000000000092')),
  array['80K', 'Test privé'],
  'RACE-01 — sans portée explicite : les courses de l’édition'
);

select ok(
  not has_function_privilege('authenticated', 'public.worker_read_source_races(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.worker_read_source_races(uuid)', 'execute'),
  'RACE-02 — lecture réservée au serveur'
);

select ok(
  has_function_privilege('service_role', 'public.worker_read_source_races(uuid)', 'execute'),
  'RACE-03 — le worker peut la lire'
);

-- ============================================================
-- 2. Écriture rattachée à l'épreuve nommée
-- ============================================================

insert into private.extraction_runs
  (id, source_snapshot_id, run_type, status, provider, model,
   engine_version, schema_version, prompt_version)
values
  ('eeeeeeee-0000-4000-8000-000000000101', 'aaaaaaaa-0000-4000-8000-000000000092',
   'fact_extract', 'completed', 'fournisseur-test', 'modele-test',
   'sources-v1.0.0', 'extractor-1.2.0', 'extract-facts-1.2.0');

insert into private.source_blocks
  (id, source_snapshot_id, extraction_run_id, block_index, section_path, heading,
   block_type, content, locator, content_hash)
values
  ('eeeeeeee-0000-4000-8000-000000000102', 'aaaaaaaa-0000-4000-8000-000000000092',
   'eeeeeeee-0000-4000-8000-000000000101', 0, '["Règlement", "80K"]'::jsonb,
   '80K', 'paragraph', 'Sifflet obligatoire. Frontale obligatoire. Gobelet obligatoire.',
   '{"cssSelector": "p"}'::jsonb, repeat('d', 64));

create function pg_temp.candidate(p_key text, p_race jsonb) returns jsonb language sql as $$
  select jsonb_build_object(
    'factType', 'equipment', 'factKey', p_key, 'valueText', p_key,
    'valueJson', jsonb_build_object('requirement', 'mandatory', 'condition', null, 'detail', null),
    'confidence', 'high', 'origin', 'ai', 'reviewState', 'needs_review', 'notes', null,
    'raceName', p_race,
    'evidence', jsonb_build_array(jsonb_build_object(
      'blockIndex', 0, 'chunkIndex', null, 'isPrimary', true, 'excerpt', 'obligatoire')))
$$;

select is(
  private.record_fact_candidates(
    'eeeeeeee-0000-4000-8000-000000000101',
    'eeeeeeee-0000-4000-8000-000000000101',
    'aaaaaaaa-0000-4000-8000-000000000092',
    jsonb_build_array(
      pg_temp.candidate('equipment.sifflet', '"80K"'::jsonb),
      pg_temp.candidate('equipment.frontale', 'null'::jsonb),
      pg_temp.candidate('equipment.gobelet', '"Trail inventé"'::jsonb)
    )
  ),
  5,
  'RACE-04 — un candidat pour l’épreuve nommée, deux pour chacun des autres'
);

select is(
  (select array_agg(race_id::text) from private.fact_candidates
   where extraction_run_id = 'eeeeeeee-0000-4000-8000-000000000101'
     and fact_key = 'equipment.sifflet'),
  array['aaaaaaaa-0000-4000-8000-000000000013'],
  'RACE-05 — nommé « 80K » : écrit pour le 80K seul'
);

select is(
  (select count(*)::integer from private.fact_candidates
   where extraction_run_id = 'eeeeeeee-0000-4000-8000-000000000101'
     and fact_key = 'equipment.frontale'),
  2,
  'RACE-06 — sans épreuve nommée : écrit pour toutes les courses de la portée'
);

select is(
  (select count(*)::integer from private.fact_candidates
   where extraction_run_id = 'eeeeeeee-0000-4000-8000-000000000101'
     and fact_key = 'equipment.gobelet'),
  2,
  'RACE-07 — nom inconnu : retombe sur toute la portée plutôt que de se perdre'
);

-- ============================================================
-- 3. Le nom ne sort jamais de la portée
-- ============================================================

insert into public.source_race_scopes (source_id, race_id) values
  ('aaaaaaaa-0000-4000-8000-000000000091', 'aaaaaaaa-0000-4000-8000-000000000014');

select is(
  (select array_agg(race_name)
   from public.worker_read_source_races('aaaaaaaa-0000-4000-8000-000000000092')),
  array['Test privé'],
  'RACE-08 — portée explicite : ses seules courses'
);

select is(
  private.record_fact_candidates(
    'eeeeeeee-0000-4000-8000-000000000101',
    'eeeeeeee-0000-4000-8000-000000000101',
    'aaaaaaaa-0000-4000-8000-000000000092',
    jsonb_build_array(pg_temp.candidate('equipment.couverture', '"80K"'::jsonb))
  ),
  1,
  'RACE-09 — une course hors portée nommée : un seul candidat'
);

select is(
  (select array_agg(race_id::text) from private.fact_candidates
   where extraction_run_id = 'eeeeeeee-0000-4000-8000-000000000101'
     and fact_key = 'equipment.couverture'),
  array['aaaaaaaa-0000-4000-8000-000000000014'],
  'RACE-10 — … écrit pour la portée de la source, jamais pour la course nommée hors d’elle'
);

select * from finish();

rollback;
