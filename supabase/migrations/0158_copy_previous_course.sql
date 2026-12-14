-- PLUKA V1 — Reprendre le parcours d'une épreuve depuis l'édition précédente
-- File target: supabase/migrations/0158_copy_previous_course.sql
-- Référence : migrations 0025, 0059, 0094, 0098, 0110 · 05_ROUTES_FLOWS §12.1 · AGENTS §14
--
-- DÉCISION PRODUIT DU 2026-12-14
--
-- Une course revient chaque année, et son parcours change peu. L'organisation
-- reprend, d'un geste et épreuve par épreuve, ce qu'elle avait saisi l'an
-- dernier : points de passage (nom, type, kilomètre, altitude, position), drop
-- bags et assistance autorisés, barrières horaires décalées à la nouvelle date
-- (en heure locale, comme 0059), et contenu des ravitaillements.
--
-- Ce qui ne suit pas : la trace GPX (elle se redonne), et les informations
-- officielles (elles se revalident à partir des documents de l'année, §13).
--
-- L'épreuve source est celle du même nom court (`slug`) dans l'édition la plus
-- récente avant celle-ci, du même événement. La reprise ne remplace rien :
-- une épreuve qui a déjà des points la refuse. Elle passe par
-- `set_race_waypoints` (0098) : segments, barrières et gardes sont les mêmes
-- qu'une saisie à la main.

begin;

-- ============================================================
-- 01. L'épreuve à reprendre
-- ============================================================
create or replace function private.previous_edition_race(p_race_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select previous.id
  from public.races target
  join public.editions target_edition on target_edition.id = target.edition_id
  join public.editions previous_edition
    on previous_edition.event_id = target_edition.event_id
   and previous_edition.year < target_edition.year
  join public.races previous
    on previous.edition_id = previous_edition.id
   and previous.slug = target.slug
  where target.id = p_race_id
    and exists (select 1 from public.race_waypoints w where w.race_id = previous.id)
  order by previous_edition.year desc
  limit 1;
$$;

revoke all on function private.previous_edition_race(uuid) from public, anon, authenticated;

-- ============================================================
-- 02. Ce que l'écran propose
-- ============================================================
-- Rend l'année et le nombre de points à reprendre, ou rien : l'épreuve a déjà
-- un parcours, ou aucune édition précédente n'en a.
create or replace function public.previous_race_course(p_race_id uuid)
returns table (source_year integer, waypoint_count integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_source uuid;
begin
  if not (private.user_can_manage_race(p_race_id, 'editor') or private.is_pluka_admin()) then
    raise exception 'action non autorisée sur cette épreuve' using errcode = '42501';
  end if;
  if exists (select 1 from public.race_waypoints w where w.race_id = p_race_id) then
    return;
  end if;

  v_source := private.previous_edition_race(p_race_id);
  if v_source is null then
    return;
  end if;

  return query
  select ed.year::integer, (select count(*)::integer from public.race_waypoints w where w.race_id = v_source)
  from public.races r
  join public.editions ed on ed.id = r.edition_id
  where r.id = v_source;
end;
$$;

revoke all on function public.previous_race_course(uuid) from public, anon;
grant execute on function public.previous_race_course(uuid) to authenticated;

-- ============================================================
-- 03. Reprendre
-- ============================================================
-- Rend le nombre de points repris.
create or replace function public.copy_previous_race_course(p_race_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source uuid;
  v_target public.races;
  v_source_race public.races;
  v_days integer;
  v_count integer;
begin
  if not (private.user_can_manage_race(p_race_id, 'editor') or private.is_pluka_admin()) then
    raise exception 'action non autorisée sur cette épreuve' using errcode = '42501';
  end if;

  select * into v_target from public.races r where r.id = p_race_id for update;
  if not found then
    raise exception 'épreuve introuvable' using errcode = 'P0002';
  end if;

  -- Rien ne s'écrase : un parcours déjà saisi se corrige à la main.
  if exists (select 1 from public.race_waypoints w where w.race_id = p_race_id) then
    raise exception 'COURSE_NOT_EMPTY : cette épreuve a déjà ses points de passage'
      using errcode = 'object_not_in_prerequisite_state';
  end if;

  v_source := private.previous_edition_race(p_race_id);
  if v_source is null then
    raise exception 'aucun parcours à reprendre' using errcode = 'P0002';
  end if;
  select * into v_source_race from public.races r where r.id = v_source;

  -- Le même décalage que 0059, d'une édition à l'autre, appliqué en heure
  -- locale : une barrière à 14 h reste à 14 h, même si l'heure d'été sépare
  -- les deux éditions.
  select target_edition.start_date - source_edition.start_date into v_days
  from public.editions target_edition, public.editions source_edition
  where target_edition.id = v_target.edition_id and source_edition.id = v_source_race.edition_id;

  perform public.set_race_waypoints(
    p_race_id,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', w.name,
        'waypointType', w.waypoint_type,
        'distanceKm', w.distance_km,
        'cutoffAt', (
          select ((c.cutoff_datetime at time zone v_source_race.timezone)
                   + make_interval(days => v_days)) at time zone v_target.timezone
          from public.race_cutoffs c
          where c.race_waypoint_id = w.id
          order by c.cutoff_type
          limit 1
        ),
        'cutoffType', (
          select c.cutoff_type from public.race_cutoffs c
          where c.race_waypoint_id = w.id order by c.cutoff_type limit 1
        ),
        'dropBagAllowed', w.drop_bag_allowed,
        'assistanceAllowed', w.assistance_allowed
      ) order by w.sort_order)
      from public.race_waypoints w
      where w.race_id = v_source
    ), '[]'::jsonb)
  );

  -- Ce que `set_race_waypoints` ne saisit pas : la position et l'altitude.
  update public.race_waypoints target
  set latitude = source.latitude,
      longitude = source.longitude,
      altitude_m = source.altitude_m
  from public.race_waypoints source
  where target.race_id = p_race_id
    and source.race_id = v_source
    and source.sort_order = target.sort_order;

  -- Le contenu des ravitaillements, point pour point.
  insert into public.race_aid_station_items
    (race_waypoint_id, nutrition_product_id, label, estimated_portion_label,
     availability_notes, sort_order, kind)
  select target.id, item.nutrition_product_id, item.label, item.estimated_portion_label,
    item.availability_notes, item.sort_order, item.kind
  from public.race_aid_station_items item
  join public.race_waypoints source on source.id = item.race_waypoint_id
  join public.race_waypoints target
    on target.race_id = p_race_id and target.sort_order = source.sort_order
  where source.race_id = v_source;

  select count(*)::integer into v_count from public.race_waypoints w where w.race_id = p_race_id;

  perform private.record_audit(
    'race.course_copy', 'races', p_race_id,
    jsonb_build_object('sourceRaceId', v_source, 'waypoints', v_count, 'shiftDays', v_days)
  );

  return v_count;
end;
$$;

revoke all on function public.copy_previous_race_course(uuid) from public, anon;
grant execute on function public.copy_previous_race_course(uuid) to authenticated;

commit;
