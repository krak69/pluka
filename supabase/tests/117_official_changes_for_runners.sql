-- PLUKA — Le coureur voit qu'une information officielle de sa course a changé
-- Référence : 00_PRODUCT_SPEC §17.4 et §35 · 03_PRIVACY_RLS §35 et §120 · migration 0149
--
-- `list_official_changes` lit une version remplacée, que la RLS des faits ne
-- rend plus : la fonction contourne donc la RLS et doit porter elle-même la
-- propriété de la participation. Positif (le coureur) et négatif (un autre
-- coureur, l'organisation propriétaire) pour la lecture comme pour
-- « J'ai pris connaissance ».

begin;

create extension if not exists pgtap;

select plan(11);

\ir _personas.psql

-- La veste imperméable de la fixture (version 1, publiée) devient « Veste et
-- surpantalon » : version 2, et le changement concerne la préparation de Runner A.
insert into public.race_fact_versions
  (id, fact_id, version_number, value_text, workflow_status, published_at,
   published_by_user_id, supersedes_version_id)
values
  ('ffffffff-0000-4000-8000-000000000011', 'aaaaaaaa-0000-4000-8000-000000000093',
   2, 'Veste et surpantalon', 'published', now(),
   '55555555-5555-4555-8555-555555555555', 'aaaaaaaa-0000-4000-8000-000000000094');

insert into public.race_change_events
  (id, race_id, fact_id, from_version_id, to_version_id, severity, title, change_kind)
values
  ('ffffffff-0000-4000-8000-000000000012', 'aaaaaaaa-0000-4000-8000-000000000013',
   'aaaaaaaa-0000-4000-8000-000000000093', 'aaaaaaaa-0000-4000-8000-000000000094',
   'ffffffff-0000-4000-8000-000000000011', 'important', 'veste-impermeable', 'revised');

insert into public.participant_change_impacts
  (change_event_id, participant_race_id, impacted_module)
values
  ('ffffffff-0000-4000-8000-000000000012', 'aaaaaaaa-0000-4000-8000-000000000031', 'preparation'),
  ('ffffffff-0000-4000-8000-000000000012', 'aaaaaaaa-0000-4000-8000-000000000031', 'course');

-- ============================================================
-- Runner A lit son changement
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is(
  (select count(*)::int from public.list_official_changes('aaaaaaaa-0000-4000-8000-000000000031')),
  1,
  'OC-01 — un changement, une ligne, quel que soit le nombre de modules'
);

select is(
  (select previous_text || ' → ' || new_text
   from public.list_official_changes('aaaaaaaa-0000-4000-8000-000000000031')),
  'Veste imperméable à coutures étanchées → Veste et surpantalon',
  'OC-02 — la valeur d''avant et celle d''après, même remplacée'
);

select is(
  (select category::text || ':' || array_to_string(modules, ',') || ':' || seen::text
   from public.list_official_changes('aaaaaaaa-0000-4000-8000-000000000031')),
  'equipment:course,preparation:false',
  'OC-03 — catégorie, modules concernés, pas encore consulté'
);

reset role;

-- ============================================================
-- Ni un autre coureur, ni l'organisation
-- ============================================================

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select throws_ok(
  $$ select * from public.list_official_changes('aaaaaaaa-0000-4000-8000-000000000031') $$,
  'P0002', null,
  'OC-04 — Runner B ne lit pas les changements de Runner A : introuvable'
);

select throws_ok(
  $$ select public.acknowledge_official_changes('aaaaaaaa-0000-4000-8000-000000000031') $$,
  'P0002', null,
  'OC-05 — Runner B ne referme pas à la place de Runner A'
);

reset role;

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');

select throws_ok(
  $$ select * from public.list_official_changes('aaaaaaaa-0000-4000-8000-000000000031') $$,
  'P0002', null,
  'OC-06 — l''organisation propriétaire ne lit pas ce qu''un coureur a vu ou non'
);

reset role;

select pg_temp.act_as_anon();

select throws_ok(
  $$ select * from public.list_official_changes('aaaaaaaa-0000-4000-8000-000000000031') $$,
  '42501', null,
  'OC-07 — anonyme : la fonction n''est pas ouverte'
);

reset role;

-- ============================================================
-- « J'ai pris connaissance »
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is(
  public.acknowledge_official_changes('aaaaaaaa-0000-4000-8000-000000000031'),
  2,
  'OC-08 — les deux impacts passent à « consulté »'
);

select ok(
  (select seen from public.list_official_changes('aaaaaaaa-0000-4000-8000-000000000031')),
  'OC-09 — le changement se lit désormais comme consulté'
);

select is(
  public.acknowledge_official_changes('aaaaaaaa-0000-4000-8000-000000000031'),
  0,
  'OC-10 — refermer deux fois ne change rien'
);

reset role;

-- La réclamation d'e-mail nomme la participation et la catégorie (0149).
insert into private.notification_deliveries
  (id, kind, participant_race_id, change_event_id, idempotency_key)
values
  ('ffffffff-0000-4000-8000-000000000013', 'race_change_impact',
   'aaaaaaaa-0000-4000-8000-000000000031', 'ffffffff-0000-4000-8000-000000000012',
   'race_change_impact:test-0149');

select is(
  (select participant_race_id::text || ':' || change_category::text
   from public.worker_claim_notification('ffffffff-0000-4000-8000-000000000013')),
  'aaaaaaaa-0000-4000-8000-000000000031:equipment',
  'OC-11 — l''e-mail mène à la participation et nomme la catégorie'
);

select * from finish();

rollback;
