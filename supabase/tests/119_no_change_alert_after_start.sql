-- PLUKA — Un changement officiel publié après le départ ne prévient plus
-- Référence : 00_PRODUCT_SPEC §17.4 et §35 · SOURCES_EXTRACTION §44 et §46 · migration 0151
--
-- Positif : avant le départ, le changement touche Runner A (alerte et e-mail).
-- Négatif : à partir de l'heure de départ, aucune alerte, aucun e-mail ;
-- l'information, elle, est bien publiée.

begin;

create extension if not exists pgtap;

select plan(5);

\ir _personas.psql

create function pg_temp.change(p_id uuid, p_version uuid, p_number int, p_text text, p_from uuid)
returns uuid language plpgsql as $$
begin
  insert into public.race_fact_versions
    (id, fact_id, version_number, value_text, workflow_status, published_at,
     published_by_user_id, supersedes_version_id)
  values
    (p_version, 'aaaaaaaa-0000-4000-8000-000000000093', p_number, p_text, 'published', now(),
     '55555555-5555-4555-8555-555555555555', p_from);
  update public.race_facts set current_version_id = p_version
  where id = 'aaaaaaaa-0000-4000-8000-000000000093';
  insert into public.race_change_events
    (id, race_id, fact_id, from_version_id, to_version_id, severity, title, change_kind)
  values
    (p_id, 'aaaaaaaa-0000-4000-8000-000000000013', 'aaaaaaaa-0000-4000-8000-000000000093',
     p_from, p_version, 'critical', 'veste-impermeable', 'revised');
  return p_id;
end;
$$;

-- ============================================================
-- Avant le départ : le coureur est prévenu
-- ============================================================

update public.races set start_datetime = now() + interval '30 days'
where id = 'aaaaaaaa-0000-4000-8000-000000000013';

select pg_temp.change('ffffffff-0000-4000-8000-000000000021', 'ffffffff-0000-4000-8000-000000000022',
                      2, 'Veste et surpantalon', 'aaaaaaaa-0000-4000-8000-000000000094');

select cmp_ok(
  private.analyze_change_impact('ffffffff-0000-4000-8000-000000000021'),
  '>', 0,
  'NA-01 — avant le départ, le changement touche les coureurs'
);

select ok(
  exists (select 1 from private.notification_deliveries
          where change_event_id = 'ffffffff-0000-4000-8000-000000000021'),
  'NA-02 — avant le départ, l''e-mail est préparé'
);

-- ============================================================
-- Course partie : l'information change, personne n'est alerté
-- ============================================================

update public.races set start_datetime = now() - interval '1 hour'
where id = 'aaaaaaaa-0000-4000-8000-000000000013';

select pg_temp.change('ffffffff-0000-4000-8000-000000000023', 'ffffffff-0000-4000-8000-000000000024',
                      3, 'Veste, surpantalon et gants', 'ffffffff-0000-4000-8000-000000000022');

select is(
  private.analyze_change_impact('ffffffff-0000-4000-8000-000000000023'),
  0,
  'NA-03 — course partie : l''analyse ne trouve personne à prévenir'
);

select is(
  (select count(*)::int from public.participant_change_impacts
    where change_event_id = 'ffffffff-0000-4000-8000-000000000023')
  + (select count(*)::int from private.notification_deliveries
      where change_event_id = 'ffffffff-0000-4000-8000-000000000023'),
  0,
  'NA-04 — ni alerte dans l''app, ni e-mail'
);

select is(
  (select v.value_text from public.race_facts f
   join public.race_fact_versions v on v.id = f.current_version_id
   where f.id = 'aaaaaaaa-0000-4000-8000-000000000093'),
  'Veste, surpantalon et gants',
  'NA-05 — l''information, elle, est bien corrigée'
);

select * from finish();

rollback;
