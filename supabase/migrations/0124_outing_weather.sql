-- PLUKA — Conditions d'une sortie : demande, timeline, points sur la trace, run
-- File target: supabase/migrations/0124_outing_weather.sql
-- Référence : WEATHER_CONDITIONS §6, §12, §16, §19 à §21, §28 à §32, §90, §103 ;
-- 00_PRODUCT_SPEC §19.4 ; 04_ENTITLEMENTS §36 à §38 ; décisions du 2026-12-03.
--
-- CE QUE CETTE MIGRATION FAIT
--
-- 1. Un seul run actif par sortie ; un même calcul n'est enregistré qu'une
--    fois (§29, §89), comme pour une version de Plan (0113).
-- 2. Le coureur demande un rafraîchissement pour sa sortie : propriété, heure
--    de départ, durée, fenêtre J-14, et au plus une demande toutes les 10
--    minutes pour un même état de la sortie — une sortie modifiée a la sienne
--    tout de suite. Ses droits (Race Pass de la course liée, accès offert,
--    PLUKA+) sont revérifiés par le worker avant tout appel au fournisseur.
-- 3. Le worker lit la timeline de la sortie (§16) : ses points et leurs
--    passages. Il place sur la vraie trace les points que le moteur ajoute
--    entre eux, environ toutes les heures (§19 à §21, décision du 2026-12-03),
--    puis enregistre le run, ses points et ses nuits.
--
-- CE QU'ELLE NE FAIT PAS
--
-- Pas de séries partagées : les points d'une sortie ne servent qu'à elle. Le
-- worker les demande au fournisseur à chaque run, et un run n'est demandé que
-- lorsque la prévision manque, a vieilli ou ne décrit plus la sortie (§31,
-- §103). La trace d'une sortie ne change pas : en changer, c'est une autre
-- sortie (0120).

begin;

-- ============================================================
-- 1. Runs d'une sortie
-- ============================================================

-- §29 : un seul run actif par sortie ; les autres restent, `stale`.
create unique index ux_weather_runs_active_outing
  on public.weather_forecast_runs (outing_id)
  where status = 'active' and outing_id is not null;

-- §89 : un même calcul (même entrée, même obtention) n'est enregistré qu'une fois.
create unique index ux_weather_runs_outing_hash_fetch
  on public.weather_forecast_runs (outing_id, input_hash, fetched_at)
  where outing_id is not null and input_hash is not null;

-- ============================================================
-- 2. Le coureur demande un rafraîchissement
-- ============================================================

/*
 * Rend `queued`, ou `already_queued` si une demande pour le même état de la
 * sortie attend déjà dans la même tranche de 10 minutes. Refuse : sans
 * session (42501), une sortie d'un autre (42501), sans heure de départ
 * (22023, NO_START), sans durée (22023, NO_DURATION), hors de la fenêtre J-14
 * (22023, OUTSIDE_WINDOW).
 *
 * L'état de la sortie — heure, durée, points et leurs passages — entre dans la
 * clé : une sortie modifiée n'attend pas la tranche suivante pour sa nouvelle
 * prévision. Les droits et la fraîcheur fine se décident ailleurs (domaine,
 * worker).
 */
create or replace function public.request_outing_weather_refresh(p_outing_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_owner uuid;
  v_start timestamptz;
  v_timezone text;
  v_duration integer;
  v_days integer;
  v_state text;
  v_key text;
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  select o.user_id, o.planned_start_datetime, o.timezone, o.planned_duration_seconds
  into v_owner, v_start, v_timezone, v_duration
  from public.outings o
  where o.id = p_outing_id;

  if v_owner is null or v_owner <> v_user then
    raise exception 'sortie inaccessible' using errcode = '42501';
  end if;
  if v_start is null then
    raise exception 'NO_START' using errcode = '22023';
  end if;
  if v_duration is null then
    raise exception 'NO_DURATION' using errcode = '22023';
  end if;

  -- §6 : 0 <= jours avant le départ <= 14, en jours du fuseau de la sortie.
  v_days := (v_start at time zone v_timezone)::date - (now() at time zone v_timezone)::date;
  if v_days < 0 or v_days > 14 then
    raise exception 'OUTSIDE_WINDOW' using errcode = '22023';
  end if;

  select md5(
    extract(epoch from v_start)::text || ':' || v_duration::text || ':' || coalesce((
      select string_agg(
        w.id::text || '@' || w.distance_km::text || '@'
          || coalesce(w.planned_elapsed_seconds::text, '-'),
        ',' order by w.sort_order
      )
      from public.outing_waypoints w
      where w.outing_id = p_outing_id
    ), '')
  ) into v_state;

  v_key := 'weather.refresh:outing:' || p_outing_id::text || ':' || v_state || ':'
    || floor(extract(epoch from now()) / 600)::bigint::text;

  insert into private.outbox_events
    (event_type, aggregate_type, aggregate_id, payload, idempotency_key)
  values (
    'weather.refresh',
    'outing',
    p_outing_id,
    jsonb_build_object('outingId', p_outing_id, 'idempotencyKey', v_key),
    v_key
  )
  on conflict (idempotency_key) do nothing;

  return case when found then 'queued' else 'already_queued' end;
end;
$$;

-- ============================================================
-- 3. Le worker
-- ============================================================

/*
 * La timeline d'une sortie, pour le moteur Conditions (§16) : son départ, sa
 * durée, son fuseau et ses points dans l'ordre du parcours, avec leur
 * position et leur passage. Le ravito d'une sortie (`aid`) se lit
 * `aid_station`, comme une course. Rend null pour une sortie inconnue.
 */
create or replace function public.worker_weather_outing(p_outing_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'outingId', o.id,
    'userId', o.user_id,
    'linkedParticipantRaceId', o.linked_participant_race_id,
    'status', o.status::text,
    'startAt', o.planned_start_datetime,
    'durationSeconds', o.planned_duration_seconds,
    'timezone', o.timezone,
    -- La trace d'une sortie ne change pas (0120) : la sortie suffit à la nommer.
    'geometryKey', case when o.geometry is null then null else 'outing:' || o.id::text end,
    'points', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'kind', case w.point_type when 'aid' then 'aid_station' else w.point_type::text end,
        'label', w.name,
        'distanceKm', w.distance_km,
        'latitude', w.latitude,
        'longitude', w.longitude,
        'altitudeM', w.altitude_m,
        'elapsedSeconds', w.planned_elapsed_seconds
      ) order by w.sort_order)
      from public.outing_waypoints w
      where w.outing_id = o.id
    ), '[]'::jsonb)
  )
  from public.outings o
  where o.id = p_outing_id;
$$;

/*
 * Les positions sur la vraie trace de la sortie, aux distances demandées
 * (§21) : la trace est projetée en Web Mercator, qui garde les proportions
 * localement, interpolée avec son altitude, puis ramenée en latitude et
 * longitude — comme un point de course sans coordonnées (0113). Sans trace,
 * rien : un point qui ne peut pas être placé n'est pas inventé.
 */
create or replace function public.worker_outing_trace_positions(
  p_outing_id uuid,
  p_distances_km numeric[]
)
returns table (
  distance_km numeric,
  latitude numeric,
  longitude numeric,
  altitude_m integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with trace as (
    select extensions.st_transform(o.geometry, 3857) as mercator, o.distance_km as length_km
    from public.outings o
    where o.id = p_outing_id
      and o.geometry is not null
      and coalesce(o.distance_km, 0) > 0
  ),
  placed as (
    select wanted.km,
           extensions.st_transform(
             extensions.st_lineinterpolatepoint(
               trace.mercator,
               least(1, greatest(0, wanted.km / trace.length_km))::double precision
             ),
             4326
           ) as point
    from trace
    cross join unnest(p_distances_km) as wanted(km)
  )
  select placed.km,
         round(extensions.st_y(placed.point)::numeric, 6),
         round(extensions.st_x(placed.point)::numeric, 6),
         round(extensions.st_z(placed.point))::integer
  from placed;
$$;

/*
 * Enregistre le run d'une sortie, ses points et ses nuits (§28, §29, §44).
 *
 * - Rejouer le même calcul (même sortie, même empreinte, même obtention) rend
 *   le run existant (§89).
 * - Une sortie supprimée, ou dont l'heure de départ a changé pendant le
 *   calcul, ne reçoit pas ce run : il ne la décrit plus. Rend null.
 * - Un run réussi devient l'actif ; l'ancien passe `stale`, conservé.
 * - Un run échoué est conservé pour le diagnostic, sans point ; l'actif reste
 *   l'actif (§90).
 * - Un point de la sortie retiré entre-temps garde sa prévision, sans lien.
 */
create or replace function public.worker_record_outing_weather_run(
  p_run jsonb,
  p_points jsonb,
  p_periods jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outing uuid := (p_run ->> 'outingId')::uuid;
  v_start timestamptz := (p_run ->> 'startAt')::timestamptz;
  v_hash text := p_run ->> 'inputHash';
  v_fetched timestamptz := (p_run ->> 'fetchedAt')::timestamptz;
  v_failed boolean := (p_run ->> 'completeness') = 'failed';
  v_completeness text := p_run ->> 'completeness';
  v_run uuid;
begin
  -- Deux enregistrements concurrents pour une même sortie passent l'un après l'autre.
  perform pg_advisory_xact_lock(hashtextextended('weather_run:outing:' || v_outing::text, 0));

  if not exists (
    select 1 from public.outings
    where id = v_outing and planned_start_datetime = v_start
  ) then
    return null;
  end if;

  select id into v_run
  from public.weather_forecast_runs
  where outing_id = v_outing and input_hash = v_hash and fetched_at = v_fetched;
  if v_run is not null then
    return v_run;
  end if;

  if not v_failed then
    update public.weather_forecast_runs
    set status = 'stale'
    where outing_id = v_outing and status = 'active';
  end if;

  insert into public.weather_forecast_runs
    (scope, outing_id, provider, provider_model, forecast_issued_at, fetched_at, timezone,
     input_hash, status, conditions_engine_version, sampling_config_version, astronomy_version,
     provider_config_version, normalizer_version, input_snapshot, completeness_status,
     failure_code)
  values (
    'outing', v_outing, p_run ->> 'provider', p_run ->> 'providerModel',
    nullif(p_run ->> 'forecastIssuedAt', '')::timestamptz, v_fetched, p_run ->> 'timezone',
    v_hash, case when v_failed then 'failed' else 'active' end::public.weather_run_status,
    p_run ->> 'conditionsEngineVersion', p_run ->> 'routePointsVersion',
    p_run ->> 'astronomyVersion', p_run ->> 'providerConfigVersion',
    p_run ->> 'normalizerVersion', coalesce(p_run -> 'inputSnapshot', '{}'::jsonb),
    case when v_completeness in ('complete', 'partial') then v_completeness else 'unknown' end
      ::public.weather_run_completeness,
    case when v_failed then coalesce(nullif(p_run ->> 'failureCode', ''), 'provider_failed') end
  )
  returning id into v_run;

  if v_failed then
    return v_run;
  end if;

  insert into public.weather_forecast_points
    (weather_run_id, point_key, outing_waypoint_id, latitude, longitude, route_altitude_m,
     planned_datetime, distance_km, elapsed_seconds, temperature_c, apparent_temperature_c,
     precipitation_probability_pct, precipitation_amount_mm, wind_speed_kmh, wind_gust_kmh,
     wind_direction_deg, weather_code, provider_payload, forecast_issued_at, fetched_at)
  select v_run,
         point ->> 'pointKey',
         (select w.id from public.outing_waypoints w
          where w.id = nullif(point ->> 'outingWaypointId', '')::uuid
            and w.outing_id = v_outing),
         (point ->> 'latitude')::numeric,
         (point ->> 'longitude')::numeric,
         (point ->> 'routeAltitudeM')::integer,
         (point ->> 'plannedDatetime')::timestamptz,
         (point ->> 'distanceKm')::numeric,
         (point ->> 'elapsedSeconds')::integer,
         (point ->> 'temperatureC')::numeric,
         (point ->> 'apparentTemperatureC')::numeric,
         (point ->> 'precipitationProbabilityPct')::numeric,
         (point ->> 'precipitationAmountMm')::numeric,
         (point ->> 'windSpeedKmh')::numeric,
         (point ->> 'windGustKmh')::numeric,
         (point ->> 'windDirectionDeg')::smallint,
         point ->> 'weatherCode',
         point -> 'providerPayload',
         nullif(point ->> 'forecastIssuedAt', '')::timestamptz,
         (point ->> 'fetchedAt')::timestamptz
  from jsonb_array_elements(coalesce(p_points, '[]'::jsonb)) as point;

  insert into public.condition_periods
    (weather_run_id, condition_type, source, start_datetime, end_datetime,
     start_elapsed_seconds, end_elapsed_seconds, start_point_key, end_point_key, summary)
  select v_run, 'night', 'astronomy',
         (period ->> 'startDatetime')::timestamptz,
         (period ->> 'endDatetime')::timestamptz,
         (period ->> 'startElapsedSeconds')::integer,
         (period ->> 'endElapsedSeconds')::integer,
         period ->> 'startPointKey',
         period ->> 'endPointKey',
         jsonb_build_object(
           'fromStart', coalesce((period ->> 'fromStart')::boolean, false),
           'untilFinish', coalesce((period ->> 'untilFinish')::boolean, false)
         )
  from jsonb_array_elements(coalesce(p_periods, '[]'::jsonb)) as period;

  return v_run;
end;
$$;

-- ============================================================
-- 4. Droits d'exécution, fonction par fonction
-- ============================================================

revoke all on function public.request_outing_weather_refresh(uuid) from public, anon;
grant execute on function public.request_outing_weather_refresh(uuid) to authenticated;

revoke all on function public.worker_weather_outing(uuid) from public, anon, authenticated;
revoke all on function public.worker_outing_trace_positions(uuid, numeric[])
  from public, anon, authenticated;
revoke all on function public.worker_record_outing_weather_run(jsonb, jsonb, jsonb)
  from public, anon, authenticated;

grant execute on function public.worker_weather_outing(uuid) to service_role;
grant execute on function public.worker_outing_trace_positions(uuid, numeric[]) to service_role;
grant execute on function public.worker_record_outing_weather_run(jsonb, jsonb, jsonb)
  to service_role;

commit;
