-- PLUKA V1 — Une seule distance, un seul D+, un seul D- par épreuve
-- File target: supabase/migrations/0150_race_course_figures_sync.sql
-- Référence : docs/00_PRODUCT_SPEC.md §17.4, §35 · docs/02_DATA_MODEL.md §6.4 ·
--             docs/engines/SOURCES_EXTRACTION.md §35, §44, §46 · AGENTS §14 ·
--             migrations 0043 (corriger une information), 0081 (vagues), 0149
--
-- DÉCISION PRODUIT DU 2026-12-12
--
-- La distance et les dénivelés d'une épreuve existaient à deux endroits : la
-- fiche (`races.distance_km`, `elevation_gain_m`, `elevation_loss_m`), saisie
-- dans Épreuves et lue par les résumés, la page publique, le site et le
-- contrôle du GPX ; et l'information officielle « Parcours » (`course/distance`,
-- `course/elevation_gain`, `course/elevation_loss`), versionnée, publiée depuis
-- un document, qui prévient les coureurs. Publier 33 km laissait la fiche à
-- 30 km : le coureur lisait les deux sur le même écran.
--
-- Clément a tranché : les deux se synchronisent, dans les deux sens.
--
-- - Publier, corriger ou restaurer l'une de ces trois informations met la
--   fiche à jour, dans la même transaction. Un retrait ne touche pas la fiche :
--   elle garde la dernière valeur connue (la distance ne peut pas être vide).
-- - Modifier l'un de ces chiffres dans la fiche publie une nouvelle version de
--   l'information, au nom de la personne qui l'a fait, avec la source « Saisie
--   de l'organisation » (ou « Saisie PLUKA » pour un admin hors organisation).
--   C'est un changement officiel comme un autre : `race_change_events`, outbox,
--   analyse d'impact, e-mail et section « Changements officiels » du coureur.
--   Le Plan n'est jamais réécrit (§46).
-- - Quand l'information n'existait pas encore, la valeur que la fiche portait
--   jusque-là devient la version 1, aussitôt remplacée par la nouvelle : le
--   coureur lit « 30 km → 33 km », pas une « nouvelle information » qui
--   tairait le chiffre sur lequel il s'est préparé.
-- - Seul un geste humain publie (§30) : une écriture sans utilisateur
--   (service_role, migration) met la fiche à jour sans rien publier.
--
-- Le verrou de transaction `pluka.course_figure_gesture` empêche chaque sens
-- de relancer l'autre — même principe que `pluka.wave_gesture` (0081). Sans
-- lui, une distance publiée à 42,195 km, arrondie à 42,20 dans la fiche,
-- republierait 42,20.

begin;

-- ============================================================
-- 01. Lire une valeur publiée dans l'unité de la fiche
-- ============================================================

-- Une unité inconnue ne se devine pas (AGENTS §38) : null, et la fiche ne
-- bouge pas.
create or replace function private.course_figure_of(
  p_fact_key text,
  p_value_number numeric,
  p_unit text
)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_value_number is null then null
    when p_fact_key = 'course/distance' then
      case lower(coalesce(nullif(btrim(p_unit), ''), 'km'))
        when 'km' then p_value_number
        when 'm' then p_value_number / 1000
      end
    when p_fact_key in ('course/elevation_gain', 'course/elevation_loss') then
      case lower(coalesce(nullif(btrim(p_unit), ''), 'm'))
        when 'm' then p_value_number
        when 'km' then p_value_number * 1000
      end
  end;
$$;

comment on function private.course_figure_of(text, numeric, text) is
  '0150 : la valeur d''une information de parcours dans l''unité de la fiche (km pour la distance, m pour les dénivelés) ; null si l''unité n''est pas lisible.';

-- ============================================================
-- 02. L'information publiée met la fiche à jour
-- ============================================================

create or replace function private.sync_race_from_course_fact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version public.race_fact_versions;
  v_figure numeric;
begin
  if new.fact_key not in ('course/distance', 'course/elevation_gain', 'course/elevation_loss')
     or new.archived_at is not null
     or new.current_version_id is null then
    return null;
  end if;

  -- La fiche est à l'origine de ce changement : elle porte déjà la valeur.
  if coalesce(current_setting('pluka.course_figure_gesture', true), '') = 'on' then
    return null;
  end if;

  select * into v_version from public.race_fact_versions v where v.id = new.current_version_id;
  if v_version.workflow_status is distinct from 'published' then
    return null;
  end if;

  v_figure := private.course_figure_of(new.fact_key, v_version.value_number, v_version.unit);
  if v_figure is null then
    return null;
  end if;

  perform set_config('pluka.course_figure_gesture', 'on', true);

  -- Une valeur que la fiche ne peut pas porter (distance nulle, dénivelé
  -- négatif) la laisse telle quelle plutôt que de faire échouer la publication.
  if new.fact_key = 'course/distance' then
    if round(v_figure, 2) > 0 and round(v_figure, 2) < 100000 then
      update public.races set distance_km = round(v_figure, 2)
      where id = new.race_id and distance_km is distinct from round(v_figure, 2);
    end if;
  elsif v_figure >= 0 and v_figure < 100000 then
    if new.fact_key = 'course/elevation_gain' then
      update public.races set elevation_gain_m = round(v_figure)::integer
      where id = new.race_id and elevation_gain_m is distinct from round(v_figure)::integer;
    else
      update public.races set elevation_loss_m = round(v_figure)::integer
      where id = new.race_id and elevation_loss_m is distinct from round(v_figure)::integer;
    end if;
  end if;

  perform set_config('pluka.course_figure_gesture', '', true);
  return null;
end;
$$;

comment on function private.sync_race_from_course_fact() is
  '0150 : publier, corriger ou restaurer la distance, le D+ ou le D- d''une épreuve met sa fiche à jour. Un retrait ne la touche pas.';

create trigger trg_race_facts_course_figure
  after insert or update of current_version_id, archived_at on public.race_facts
  for each row execute function private.sync_race_from_course_fact();

-- ============================================================
-- 03. La fiche modifiée publie l'information
-- ============================================================

create or replace function private.publish_course_figure(
  p_race_id uuid,
  p_fact_key text,
  p_previous numeric,
  p_value numeric,
  p_unit text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_who record;
  v_by_org boolean;
  v_trust public.trust_level;
  v_org_validator uuid;
  v_edition_id uuid;
  v_source record;
  v_fact public.race_facts;
  v_current public.race_fact_versions;
  v_from uuid;
  v_next integer;
  v_version_id uuid;
  v_note constant text := 'Modifié dans la fiche de l''épreuve';
  -- 80 et non 80.00 : l'information garde le chiffre tel qu'il a été saisi.
  v_previous numeric := trim_scale(p_previous);
  v_value numeric := trim_scale(p_value);
begin
  select * into v_who from private.fact_gesture_authority(p_race_id);
  v_by_org := v_who.authority = 'organization_member';
  -- §32 et §4.2 : l'organisation publie « Officielle », un admin PLUKA hors
  -- organisation « Validée PLUKA ».
  v_trust := case when v_by_org then 'official' else 'pluka_validated' end;
  v_org_validator := case when v_by_org then v_who.organization_id else null end;

  select r.edition_id into v_edition_id from public.races r where r.id = p_race_id;
  select * into v_source from private.manual_source_of(
    v_edition_id, v_who.actor_user_id, v_who.organization_id, v_by_org
  );

  select * into v_fact from public.race_facts f
  where f.race_id = p_race_id and f.fact_key = p_fact_key
  for update;

  if v_fact.id is null then
    insert into public.race_facts (race_id, category, fact_key)
    values (p_race_id, 'course', p_fact_key)
    returning * into v_fact;
  end if;

  if v_fact.current_version_id is not null then
    select * into v_current from public.race_fact_versions v where v.id = v_fact.current_version_id;

    -- L'information dit déjà ce chiffre : rien à publier.
    if v_fact.archived_at is null
       and private.course_figure_of(p_fact_key, v_current.value_number, v_current.unit)
           is not distinct from v_value then
      return;
    end if;

    v_from := v_current.id;
  end if;

  select coalesce(max(v.version_number), 0) into v_next
  from public.race_fact_versions v where v.fact_id = v_fact.id;

  -- Pas encore d'information : la valeur que la fiche portait jusqu'ici
  -- devient la version d'avant, pour que le changement se lise « avant → après ».
  if v_from is null and v_previous is not null then
    v_next := v_next + 1;

    insert into public.race_fact_versions
      (fact_id, version_number, value_number, unit, trust_level, workflow_status,
       created_by_user_id, published_by_user_id, validated_by_user_id,
       validated_by_organization_id, validated_at, published_at)
    values (
      v_fact.id, v_next, v_previous, p_unit, v_trust, 'published',
      v_who.actor_user_id, v_who.actor_user_id, v_who.actor_user_id,
      v_org_validator, now(), now()
    )
    returning id into v_from;

    insert into public.fact_sources (fact_version_id, source_id, source_snapshot_id, is_primary)
    values (v_from, v_source.manual_source_id, v_source.manual_snapshot_id, true);

    insert into private.fact_publication_acts
      (race_id, fact_id, fact_version_id, action, actor_user_id, authority, actor_role,
       trust_level, published_value, note)
    values (
      p_race_id, v_fact.id, v_from, 'publish', v_who.actor_user_id, v_who.authority,
      v_who.actor_role, v_trust,
      jsonb_build_object('valueNumber', v_previous, 'unit', p_unit),
      'Valeur de la fiche de l''épreuve avant modification'
    );
  end if;

  v_next := v_next + 1;

  insert into public.race_fact_versions
    (fact_id, version_number, value_number, unit, trust_level, workflow_status,
     supersedes_version_id, created_by_user_id, published_by_user_id, validated_by_user_id,
     validated_by_organization_id, validated_at, published_at)
  values (
    v_fact.id, v_next, v_value, p_unit, v_trust, 'published',
    v_from, v_who.actor_user_id, v_who.actor_user_id, v_who.actor_user_id,
    v_org_validator, now(), now()
  )
  returning id into v_version_id;

  insert into public.fact_sources (fact_version_id, source_id, source_snapshot_id, is_primary)
  values (v_version_id, v_source.manual_source_id, v_source.manual_snapshot_id, true);

  if v_from is not null then
    update public.race_fact_versions set workflow_status = 'superseded'
    where id = v_from and workflow_status = 'published';
  end if;

  -- Une information retirée revient avec la valeur de la fiche.
  update public.race_facts
  set current_version_id = v_version_id, archived_at = null
  where id = v_fact.id;

  perform private.signal_fact_change(
    p_race_id, v_fact.id, p_fact_key, 'course',
    case when v_from is null then 'published' else 'revised' end,
    v_from, v_version_id, v_note, v_who.actor_user_id, v_org_validator
  );

  insert into private.fact_publication_acts
    (race_id, fact_id, fact_version_id, action, actor_user_id, authority, actor_role,
     trust_level, original_value, published_value, note)
  values (
    p_race_id, v_fact.id, v_version_id,
    case when v_from is null then 'publish' else 'revise' end,
    v_who.actor_user_id, v_who.authority, v_who.actor_role, v_trust,
    case when v_from is null then null
         else jsonb_build_object('valueNumber', coalesce(v_current.value_number, v_previous),
                                 'unit', coalesce(v_current.unit, p_unit)) end,
    jsonb_build_object('valueNumber', v_value, 'unit', p_unit),
    v_note
  );

  insert into private.audit_logs (actor_user_id, organization_id, action, entity_table, entity_id, after_data)
  values (
    v_who.actor_user_id, v_who.organization_id,
    case when v_from is null then 'fact.publish' else 'fact.revise' end,
    'race_fact_versions', v_version_id,
    jsonb_build_object('factKey', p_fact_key, 'trustLevel', v_trust, 'origin', 'race_sheet')
  );
end;
$$;

comment on function private.publish_course_figure(uuid, text, numeric, numeric, text) is
  '0150 : un chiffre modifié dans la fiche de l''épreuve devient une version publiée de son information de parcours, au nom de son auteur, signalée aux coureurs comme tout changement officiel.';

create or replace function private.publish_race_course_figures()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- L'information est à l'origine de ce changement : elle est déjà publiée.
  if coalesce(current_setting('pluka.course_figure_gesture', true), '') = 'on' then
    return null;
  end if;

  -- §30 : seul un geste humain publie. Une écriture technique met la fiche à
  -- jour sans rien publier.
  if (select auth.uid()) is null then
    return null;
  end if;

  perform set_config('pluka.course_figure_gesture', 'on', true);

  if new.distance_km is distinct from old.distance_km then
    perform private.publish_course_figure(
      new.id, 'course/distance', old.distance_km, new.distance_km, 'km');
  end if;

  -- Un dénivelé effacé n'efface pas l'information publiée : il n'en dit rien.
  if new.elevation_gain_m is distinct from old.elevation_gain_m and new.elevation_gain_m is not null then
    perform private.publish_course_figure(
      new.id, 'course/elevation_gain', old.elevation_gain_m, new.elevation_gain_m, 'm');
  end if;

  if new.elevation_loss_m is distinct from old.elevation_loss_m and new.elevation_loss_m is not null then
    perform private.publish_course_figure(
      new.id, 'course/elevation_loss', old.elevation_loss_m, new.elevation_loss_m, 'm');
  end if;

  perform set_config('pluka.course_figure_gesture', '', true);
  return null;
end;
$$;

comment on function private.publish_race_course_figures() is
  '0150 : modifier la distance, le D+ ou le D- dans la fiche de l''épreuve publie l''information correspondante (geste humain seulement).';

create trigger trg_races_course_figures
  after update of distance_km, elevation_gain_m, elevation_loss_m on public.races
  for each row
  when (old.distance_km is distinct from new.distance_km
        or old.elevation_gain_m is distinct from new.elevation_gain_m
        or old.elevation_loss_m is distinct from new.elevation_loss_m)
  execute function private.publish_race_course_figures();

revoke all on function private.course_figure_of(text, numeric, text) from public, anon, authenticated;
revoke all on function private.sync_race_from_course_fact() from public, anon, authenticated;
revoke all on function private.publish_course_figure(uuid, text, numeric, numeric, text) from public, anon, authenticated;
revoke all on function private.publish_race_course_figures() from public, anon, authenticated;

commit;
