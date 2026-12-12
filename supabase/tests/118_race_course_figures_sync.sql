-- PLUKA — Une seule distance, un seul D+, un seul D- par épreuve
-- Référence : 00_PRODUCT_SPEC §17.4 et §35 · 02_DATA_MODEL §6.4 ·
--             SOURCES_EXTRACTION §35 et §44 · migration 0150
--
-- La fiche de l'épreuve et l'information « Parcours » se synchronisent dans les
-- deux sens. Modifier la fiche publie une version, au nom de son auteur, et le
-- coureur voit « avant → après » ; publier, corriger ou restaurer
-- l'information met la fiche à jour, sans republier en écho. Négatifs : un
-- membre en lecture et une autre organisation ne modifient rien ; une écriture
-- sans utilisateur ne publie rien.

begin;

create extension if not exists pgtap;

select plan(18);

\ir _personas.psql

-- 0151 : un changement publié après le départ ne prévient plus personne. La
-- course de la fixture est partie le 20 juin 2026 : on la remet dans le futur
-- pour que l'analyse d'impact ait des coureurs à prévenir.
update public.races set start_datetime = now() + interval '30 days'
where id = 'aaaaaaaa-0000-4000-8000-000000000013';

-- Lue aussi pendant un retrait, que la RLS cache à l'organisation : hors RLS.
create function pg_temp.distance_fact() returns uuid language sql security definer as $$
  select id from public.race_facts
  where race_id = 'aaaaaaaa-0000-4000-8000-000000000013' and fact_key = 'course/distance'
$$;

create function pg_temp.fiche_km() returns numeric language sql as $$
  select distance_km from public.races where id = 'aaaaaaaa-0000-4000-8000-000000000013'
$$;

create function pg_temp.version_count(p_key text) returns int language sql as $$
  select count(*)::int from public.race_fact_versions v
  join public.race_facts f on f.id = v.fact_id
  where f.race_id = 'aaaaaaaa-0000-4000-8000-000000000013' and f.fact_key = p_key
$$;

-- ============================================================
-- La fiche modifiée publie l'information
-- ============================================================

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
update public.races set distance_km = 82 where id = 'aaaaaaaa-0000-4000-8000-000000000013';
reset role;

select is(
  (select string_agg(v.version_number || ':' || v.value_number || ' ' || v.unit || ':'
                     || v.workflow_status || ':' || v.trust_level, ', ' order by v.version_number)
   from public.race_fact_versions v where v.fact_id = pg_temp.distance_fact()),
  '1:80 km:superseded:official, 2:82 km:published:official',
  'CF-01 — l''ancienne valeur de la fiche devient la version 1, la nouvelle la version 2, « Officielle »'
);

select is(
  (select ce.change_kind || ':' || ce.summary || ':'
          || (ce.from_version_id = (select id from public.race_fact_versions
                                    where fact_id = pg_temp.distance_fact() and version_number = 1))::text
   from public.race_change_events ce where ce.fact_id = pg_temp.distance_fact()),
  'revised:Modifié dans la fiche de l''épreuve:true',
  'CF-02 — un seul changement signalé, de la version 1 à la version 2'
);

select is(
  (select s.source_type::text || ':' || s.title
   from public.fact_sources fs
   join public.sources s on s.id = fs.source_id
   join public.race_facts f on f.current_version_id = fs.fact_version_id
   where f.id = pg_temp.distance_fact()),
  'organizer_input:Saisie de l''organisation',
  'CF-03 — la version porte sa source : la saisie de l''organisation'
);

select private.analyze_change_impact(ce.id)
from public.race_change_events ce where ce.fact_id = pg_temp.distance_fact();

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is(
  (select category::text || ':' || previous_number || ' → ' || new_number || ' ' || new_unit
   from public.list_official_changes('aaaaaaaa-0000-4000-8000-000000000031')
   where category = 'course'),
  'course:80 → 82 km',
  'CF-04 — le coureur lit « 80 → 82 km » dans ses changements officiels'
);

reset role;

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
update public.races set name = '80K renommé' where id = 'aaaaaaaa-0000-4000-8000-000000000013';
update public.races set elevation_gain_m = 4200 where id = 'aaaaaaaa-0000-4000-8000-000000000013';
reset role;

select is(
  pg_temp.version_count('course/distance'),
  2,
  'CF-05 — renommer l''épreuve ne publie rien'
);

select is(
  (select ce.change_kind || ':' || coalesce(ce.from_version_id::text, 'sans avant') || ':'
          || v.value_number || ' ' || v.unit
   from public.race_facts f
   join public.race_change_events ce on ce.fact_id = f.id
   join public.race_fact_versions v on v.id = f.current_version_id
   where f.race_id = 'aaaaaaaa-0000-4000-8000-000000000013' and f.fact_key = 'course/elevation_gain'),
  'published:sans avant:4200 m',
  'CF-06 — un D+ jusque-là vide est une nouvelle information, sans valeur d''avant inventée'
);

-- ============================================================
-- L'information publiée met la fiche à jour
-- ============================================================

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select public.revise_race_fact(pg_temp.distance_fact(), null, 85, 'km', 'official', null);
reset role;

select is(pg_temp.fiche_km(), 85.00::numeric, 'CF-07 — corriger l''information met la fiche à jour');

select is(
  pg_temp.version_count('course/distance'),
  3,
  'CF-08 — la fiche mise à jour ne republie pas en écho'
);

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select public.revise_race_fact(pg_temp.distance_fact(), null, 84500, 'm', 'official', null);
reset role;

select is(pg_temp.fiche_km(), 84.50::numeric, 'CF-09 — une distance publiée en mètres arrive en kilomètres');

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select public.retire_race_fact(pg_temp.distance_fact(), null);
reset role;

select is(pg_temp.fiche_km(), 84.50::numeric, 'CF-10 — retirer l''information laisse la fiche intacte');

-- Une écriture technique (aucun utilisateur) ne publie rien.
-- `reset role` garde le claim JWT : on l'efface, comme une écriture service_role.
select set_config('request.jwt.claims', '', true);
update public.races set distance_km = 90 where id = 'aaaaaaaa-0000-4000-8000-000000000013';

select is(
  pg_temp.version_count('course/distance'),
  4,
  'CF-11 — sans geste humain, la fiche change sans rien publier'
);

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select public.restore_race_fact(pg_temp.distance_fact(), null);
reset role;

select is(pg_temp.fiche_km(), 84.50::numeric, 'CF-12 — restaurer l''information remet sa valeur dans la fiche');

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select public.revise_race_fact(pg_temp.distance_fact(), null, 52, 'mi', 'official', null);
reset role;

select is(pg_temp.fiche_km(), 84.50::numeric, 'CF-13 — une unité que PLUKA ne lit pas ne se devine pas : la fiche ne bouge pas');

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select public.retire_race_fact(pg_temp.distance_fact(), null);
update public.races set distance_km = 86 where id = 'aaaaaaaa-0000-4000-8000-000000000013';
reset role;

select is(
  (select (f.archived_at is null)::text || ':' || v.value_number || ' ' || v.unit
   from public.race_facts f join public.race_fact_versions v on v.id = f.current_version_id
   where f.id = pg_temp.distance_fact()),
  'true:86 km',
  'CF-14 — modifier la fiche d''une information retirée la republie avec la nouvelle valeur'
);

-- ============================================================
-- Négatifs et autorité
-- ============================================================

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
update public.races set distance_km = 99 where id = 'aaaaaaaa-0000-4000-8000-000000000013';
reset role;

select is(
  pg_temp.fiche_km() || ':' || pg_temp.version_count('course/distance'),
  '86.00:6',
  'CF-15 — un membre en lecture ne modifie ni la fiche ni l''information'
);

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
update public.races set distance_km = 99 where id = 'aaaaaaaa-0000-4000-8000-000000000013';
reset role;

select is(
  pg_temp.fiche_km() || ':' || pg_temp.version_count('course/distance'),
  '86.00:6',
  'CF-16 — une autre organisation ne modifie ni la fiche ni l''information'
);

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
update public.races set elevation_loss_m = 4100 where id = 'aaaaaaaa-0000-4000-8000-000000000013';
reset role;

select is(
  (select v.trust_level::text || ':' || s.source_type::text
   from public.race_facts f
   join public.race_fact_versions v on v.id = f.current_version_id
   join public.fact_sources fs on fs.fact_version_id = v.id
   join public.sources s on s.id = fs.source_id
   where f.race_id = 'aaaaaaaa-0000-4000-8000-000000000013' and f.fact_key = 'course/elevation_loss'),
  'pluka_validated:manual',
  'CF-17 — un admin PLUKA hors organisation publie « Validée PLUKA », jamais « Officielle »'
);

select is(
  (select count(*)::int from private.fact_publication_acts a
   join public.race_facts f on f.id = a.fact_id
   where f.id = pg_temp.distance_fact() and a.note like '%fiche%'),
  3,
  'CF-18 — chaque geste depuis la fiche est journalisé, valeur d''avant comprise'
);

select * from finish();

rollback;
