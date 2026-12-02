-- PLUKA — Mes sorties : créer, modifier, relire une sortie personnelle
-- File target: supabase/migrations/0120_outings.sql
-- Référence : 00_PRODUCT_SPEC §19 ; 02_DATA_MODEL §10.4, §14 ;
-- 03_PRIVACY_RLS §39, §87 ; 04_ENTITLEMENTS §27 à §34 ; AGENTS §23, §27, §32 ;
-- migrations 0001 (tables), 0003 (ledger `entitlement_usage`), 0005 (RLS).
--
-- 1. LA DATE SANS HEURE
--
-- §19.1 : la date est facultative, l'heure de départ aussi, et l'une peut
-- exister sans l'autre (« dimanche 6 septembre · heure de départ à définir »).
-- `planned_start_datetime` est un instant : il ne sait pas dire « ce jour-là,
-- heure inconnue ». `planned_date` porte le jour civil ; l'instant n'existe
-- que lorsque l'heure est connue, et jamais sans le jour.
--
-- 2. LES ÉCRITURES PASSENT PAR LE SERVEUR
--
-- 0005 ouvrait l'écriture directe des sorties à leur propriétaire. Or créer
-- une sortie liée consomme un quota commercial (§27, §28) : la sortie et sa
-- ligne de ledger doivent naître ensemble, sous verrou, ou pas du tout. Une
-- insertion directe contournerait le ledger (AGENTS §102). La création et la
-- modification passent donc par deux fonctions ; la suppression reste directe
-- — c'est la donnée du coureur, et §32 garantit qu'elle ne rend pas le quota.
--
-- Le droit lui-même (Race Pass, accès offert, PLUKA+) se décide dans le
-- domaine, comme partout ailleurs (`db` ne décide jamais d'un entitlement) :
-- il passe ici le droit consommé et le plafond. La fonction garantit ce que le
-- domaine ne peut pas garantir seul — la propriété, l'atomicité, l'unicité
-- d'usage par sortie (§34) et l'absence de course entre deux créations
-- simultanées sur la même participation.
--
-- 3. L'IDEMPOTENCE
--
-- Le formulaire porte l'identifiant de la sortie à créer. Un double envoi
-- retrouve la sortie déjà créée au lieu d'en créer une seconde — et de
-- consommer une seconde place du quota (AGENTS §32).
--
-- 4. LA TRACE
--
-- La géométrie est écrite telle que le domaine l'a produite (`@pluka/gpx`,
-- EWKT `LINESTRING Z`), comme celle d'une course (0008). `outing_track` la
-- relit en coordonnées pour le profil et les heures de passage, sous la RLS du
-- propriétaire. Le fichier GPX lui-même n'est pas conservé : le bucket privé
-- `outing-gpx` de 03 §87 viendra s'il faut un jour le rendre au coureur.

begin;

-- ============================================================
-- 1. Colonnes et contraintes
-- ============================================================

alter table public.outings
  add column planned_date date;

alter table public.outings
  add constraint outings_name_check
    check (char_length(btrim(name)) between 1 and 120),
  add constraint outings_start_has_date
    check (planned_start_datetime is null or planned_date is not null),
  add constraint outings_manual_conditions_check
    check (
      jsonb_typeof(manual_conditions) = 'object'
      and (manual_conditions - array['hot', 'cold', 'night']) = '{}'::jsonb
    );

comment on column public.outings.planned_date is
  'Jour civil prévu, dans `timezone`. Facultatif ; obligatoire dès que l''heure de départ est connue.';
comment on column public.outings.manual_conditions is
  'Conditions déclarées par le coureur : {hot, cold, night} booléens. Jamais déduites (00 §19.1).';

alter table public.outing_waypoints
  add constraint outing_waypoints_name_check
    check (char_length(btrim(name)) between 1 and 80);

-- Un seul départ, une seule arrivée par sortie.
create unique index ux_outing_waypoints_start
  on public.outing_waypoints (outing_id) where point_type = 'start';
create unique index ux_outing_waypoints_finish
  on public.outing_waypoints (outing_id) where point_type = 'finish';

create index if not exists ix_outings_linked_participant_race
  on public.outings (linked_participant_race_id)
  where linked_participant_race_id is not null;

-- ============================================================
-- 2. Écritures directes retirées
-- ============================================================

revoke insert, update on public.outings from authenticated;
revoke insert, update, delete on public.outing_waypoints from authenticated;

-- ============================================================
-- 3. Les points d'une sortie
-- ============================================================

-- Réécrit les points d'une sortie dans l'ordre reçu. Un point qui garde son
-- identifiant est mis à jour plutôt que recréé : la Nutrition d'une sortie
-- s'y rattachera (`nutrition_waypoints.outing_waypoint_id`).
--
-- Appelée uniquement par les deux fonctions ci-dessous, après le contrôle de
-- propriété. Le `where` du `do update` empêche malgré tout de toucher le point
-- d'une autre sortie par un identifiant forgé : la ligne est alors ignorée.
create or replace function private.write_outing_points(p_outing_id uuid, p_points jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if jsonb_typeof(p_points) is distinct from 'array' then
    raise exception 'INVALID_POINTS' using errcode = '22023';
  end if;

  delete from public.outing_waypoints w
  where w.outing_id = p_outing_id
    and w.id not in (
      select (e ->> 'id')::uuid
      from jsonb_array_elements(p_points) e
      where nullif(e ->> 'id', '') is not null
    );

  -- `unique (outing_id, sort_order)` n'est pas différable : les rangs actuels
  -- passent en négatif le temps de la réécriture.
  update public.outing_waypoints w
  set sort_order = -1 - w.sort_order
  where w.outing_id = p_outing_id;

  insert into public.outing_waypoints as w (
    id, outing_id, name, point_type, distance_km, latitude, longitude, altitude_m,
    planned_elapsed_seconds, planned_arrival_at, sort_order
  )
  select
    coalesce(nullif(x.e ->> 'id', '')::uuid, gen_random_uuid()),
    p_outing_id,
    btrim(x.e ->> 'name'),
    (x.e ->> 'pointType')::public.outing_point_type,
    (x.e ->> 'distanceKm')::numeric,
    (x.e ->> 'latitude')::numeric,
    (x.e ->> 'longitude')::numeric,
    (x.e ->> 'altitudeM')::integer,
    (x.e ->> 'plannedElapsedSeconds')::integer,
    (x.e ->> 'plannedArrivalAt')::timestamptz,
    (x.ordinality - 1)::smallint
  from jsonb_array_elements(p_points) with ordinality as x(e, ordinality)
  on conflict (id) do update
    set name = excluded.name,
        point_type = excluded.point_type,
        distance_km = excluded.distance_km,
        latitude = excluded.latitude,
        longitude = excluded.longitude,
        altitude_m = excluded.altitude_m,
        planned_elapsed_seconds = excluded.planned_elapsed_seconds,
        planned_arrival_at = excluded.planned_arrival_at,
        sort_order = excluded.sort_order
    where w.outing_id = p_outing_id;
end;
$$;

revoke all on function private.write_outing_points(uuid, jsonb) from public, anon, authenticated;

-- ============================================================
-- 4. Créer une sortie
-- ============================================================

-- p_outing : {id, name, linkedParticipantRaceId, plannedDate, plannedStartAt,
--             timezone, plannedDurationSeconds, distanceKm, elevationGainM,
--             elevationLossM, manualConditions}
-- p_geometry_ewkt : la trace, `SRID=4326;LINESTRING Z (...)`.
-- p_points : les points, départ et arrivée compris, dans l'ordre du parcours.
-- p_quota : {entitlementId, max} quand le droit qui autorise la création est
--           compté (Race Pass, accès offert) ; null sinon (PLUKA+, bêta).
create or replace function public.create_outing(
  p_outing jsonb,
  p_geometry_ewkt text,
  p_points jsonb,
  p_quota jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid := coalesce(nullif(p_outing ->> 'id', '')::uuid, gen_random_uuid());
  v_link uuid := nullif(p_outing ->> 'linkedParticipantRaceId', '')::uuid;
  v_owner uuid;
  v_entitlement uuid;
  v_max integer;
  v_used integer;
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  if v_link is not null and not private.user_owns_participant_race(v_link) then
    raise exception 'participation introuvable' using errcode = '42501';
  end if;

  if p_quota is not null then
    if v_link is null then
      raise exception 'QUOTA_WITHOUT_LINK' using errcode = '22023';
    end if;

    v_entitlement := nullif(p_quota ->> 'entitlementId', '')::uuid;
    v_max := (p_quota ->> 'max')::integer;

    if v_max is null or v_max < 0 or not exists (
      select 1 from public.entitlements e
      where e.id = v_entitlement and e.user_id = v_user
    ) then
      raise exception 'droit introuvable' using errcode = '42501';
    end if;

    -- Deux créations simultanées sur la même participation se suivent : la
    -- seconde voit l'usage de la première.
    perform pg_advisory_xact_lock(
      hashtextextended('linked-outing:' || v_user::text || ':' || v_link::text, 0)
    );
  end if;

  -- Rejeu du même formulaire : la sortie existe déjà, son usage aussi.
  select o.user_id into v_owner from public.outings o where o.id = v_id;
  if found then
    if v_owner is distinct from v_user then
      raise exception 'sortie introuvable' using errcode = '42501';
    end if;
    return v_id;
  end if;

  if p_quota is not null then
    select count(*) into v_used
    from public.entitlement_usage u
    where u.user_id = v_user
      and u.capability = 'outing.create_linked'
      and u.participant_race_id = v_link;

    if v_used >= v_max then
      raise exception 'QUOTA_EXCEEDED' using errcode = '55000';
    end if;
  end if;

  insert into public.outings (
    id, user_id, linked_participant_race_id, name, status,
    planned_date, planned_start_datetime, timezone, planned_duration_seconds,
    distance_km, elevation_gain_m, elevation_loss_m,
    geometry, simplified_geometry, manual_conditions
  ) values (
    v_id,
    v_user,
    v_link,
    btrim(p_outing ->> 'name'),
    'planned',
    (p_outing ->> 'plannedDate')::date,
    (p_outing ->> 'plannedStartAt')::timestamptz,
    coalesce(nullif(p_outing ->> 'timezone', ''), 'Europe/Paris'),
    (p_outing ->> 'plannedDurationSeconds')::integer,
    (p_outing ->> 'distanceKm')::numeric,
    (p_outing ->> 'elevationGainM')::integer,
    (p_outing ->> 'elevationLossM')::integer,
    extensions.ST_GeomFromEWKT(p_geometry_ewkt),
    extensions.ST_Force2D(extensions.ST_GeomFromEWKT(p_geometry_ewkt)),
    coalesce(p_outing -> 'manualConditions', '{}'::jsonb)
  );

  perform private.write_outing_points(v_id, p_points);

  -- §33, §34 : l'usage est consommé à la création, une fois par sortie. Il
  -- survit à la suppression de la sortie (`outing_id` passe à null).
  if p_quota is not null then
    insert into public.entitlement_usage (
      user_id, entitlement_id, capability, participant_race_id, outing_id, usage_key
    ) values (
      v_user, v_entitlement, 'outing.create_linked', v_link, v_id,
      'linked-outing:' || v_id::text
    )
    on conflict (user_id, capability, usage_key) do nothing;
  end if;

  return v_id;
end;
$$;

revoke all on function public.create_outing(jsonb, text, jsonb, jsonb) from public, anon;
grant execute on function public.create_outing(jsonb, text, jsonb, jsonb) to authenticated;

-- ============================================================
-- 5. Modifier une sortie
-- ============================================================

-- Le nom, le jour, l'heure, la durée, les conditions et les points. Ni la
-- trace, ni le lien à une course : changer l'un ou l'autre, c'est une autre
-- sortie.
create or replace function public.update_outing(
  p_outing_id uuid,
  p_outing jsonb,
  p_points jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null or not exists (
    select 1 from public.outings o where o.id = p_outing_id and o.user_id = v_user
  ) then
    raise exception 'sortie introuvable' using errcode = '42501';
  end if;

  update public.outings
  set name = btrim(p_outing ->> 'name'),
      planned_date = (p_outing ->> 'plannedDate')::date,
      planned_start_datetime = (p_outing ->> 'plannedStartAt')::timestamptz,
      timezone = coalesce(nullif(p_outing ->> 'timezone', ''), timezone),
      planned_duration_seconds = (p_outing ->> 'plannedDurationSeconds')::integer,
      manual_conditions = coalesce(p_outing -> 'manualConditions', '{}'::jsonb)
  where id = p_outing_id;

  perform private.write_outing_points(p_outing_id, p_points);
end;
$$;

revoke all on function public.update_outing(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.update_outing(uuid, jsonb, jsonb) to authenticated;

-- ============================================================
-- 6. Relire la trace
-- ============================================================

-- Les coordonnées `[longitude, latitude, altitude]`, sous la RLS : la trace
-- d'une autre personne est introuvable (03 §87).
create or replace function public.outing_track(p_outing_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select (extensions.ST_AsGeoJSON(o.geometry)::jsonb) -> 'coordinates'
  from public.outings o
  where o.id = p_outing_id;
$$;

revoke all on function public.outing_track(uuid) from public, anon;
grant execute on function public.outing_track(uuid) to authenticated;

commit;
