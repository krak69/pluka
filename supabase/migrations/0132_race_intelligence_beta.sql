/*
 * 0132 — Race Intelligence bêta : pilotes, déclenchement, runs, lecture sûre.
 *
 * docs/engines/RACE_INTELLIGENCE.md §10, §52 à §54, §91 à §98, §133 à §144,
 * §185 à §190 ; 03_PRIVACY_RLS §68 à §74 ; décisions du 2026-12-05.
 *
 * - Pilotes : la bêta n'est calculée et lue que pour les organisations que
 *   l'équipe PLUKA active (console admin), en plus du flag global
 *   `race_intelligence` porté par l'app et le worker.
 * - Déclenchement : inscrits, vagues, Plans, signaux, points et barrières
 *   demandent un recalcul. Les demandes d'une même tranche de 10 minutes n'en
 *   font qu'une, disponible à la fin de la tranche (§93, §144). Chaque nuit,
 *   les courses pilotes à venir sont redemandées.
 * - Le calcul vit dans le worker (`race-intelligence.compute`, file
 *   `pluka_insights`, 0002). Il lit un snapshot minimal sans nom ni e-mail
 *   (§114) et écrit en une transaction : le run `completed`, ses agrégats
 *   déjà masqués, et ses membres privés (§53, §186). Un run identique
 *   (mêmes entrées, mêmes versions) n'est jamais réécrit (§96, §143).
 * - Lecture : plus de lecture directe des tables Race Intelligence par
 *   l'organisation (03 §74, RACE_INTELLIGENCE §108) ; une fonction rend le
 *   dernier run utilisable, déjà sûr, avec les noms des points et des vagues.
 */

begin;

-- ============================================================
-- 1. Pilotes
-- ============================================================

create table private.race_intelligence_pilots (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  enabled_at timestamptz not null default now(),
  enabled_by_user_id uuid references public.users(id) on delete set null
);

alter table private.race_intelligence_pilots enable row level security;
revoke all on private.race_intelligence_pilots from public, anon, authenticated;

comment on table private.race_intelligence_pilots is
  'Organisations pilotes de Race Intelligence bêta (0132). Activées par l''équipe PLUKA.';

create or replace function private.race_intelligence_pilot_of_race(p_race_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.races r
    join public.editions e on e.id = r.edition_id
    join public.events ev on ev.id = e.event_id
    join private.race_intelligence_pilots p on p.organization_id = ev.organization_id
    where r.id = p_race_id
  );
$$;

revoke all on function private.race_intelligence_pilot_of_race(uuid) from public, anon, authenticated;

-- ============================================================
-- 2. Runs : ce qu'il manquait pour les lire sans recalcul
-- ============================================================

alter table public.race_intelligence_runs
  add column peloton jsonb,
  add column observations jsonb not null default '[]'::jsonb,
  add column issues jsonb not null default '[]'::jsonb,
  add column failure_code text,
  add column flow_summaries jsonb not null default '[]'::jsonb,
  add constraint race_intelligence_runs_observations_array check (jsonb_typeof(observations) = 'array'),
  add constraint race_intelligence_runs_flow_summaries_array check (jsonb_typeof(flow_summaries) = 'array'),
  add constraint race_intelligence_runs_issues_array check (jsonb_typeof(issues) = 'array');

comment on column public.race_intelligence_runs.peloton is
  'Dispersion de la course entière, sans statistique brute (0132) : base, couverture, libellé.';
comment on column public.race_intelligence_runs.observations is
  'Observations structurées du moteur (RACE_INTELLIGENCE §101) : codes, entités, mesures agrégées.';
comment on column public.race_intelligence_runs.flow_summaries is
  'Vue synthétique de chaque point (00_PRODUCT_SPEC §31.2) : premiers passages, cœur, pic, fin du flux principal — des instants et des comptes agrégés (0132).';
comment on column public.race_intelligence_runs.issues is
  'Codes RI_* du run (§150), sans identifiant de participant.';

-- §143 : un retry ne produit jamais deux runs identiques terminés.
create unique index ux_ri_runs_completed_input
  on public.race_intelligence_runs (
    race_id, mode, input_hash, algorithm_version, config_version, coalesce(calibration_version, '')
  )
  where status = 'completed';

create index ix_ri_flows_run_waypoint_time
  on public.race_intelligence_waypoint_flows (run_id, race_waypoint_id, time_bucket_start);
create index ix_ri_cutoff_summaries_run
  on public.race_intelligence_cutoff_summaries (run_id, race_cutoff_id);

-- 03 §74 : l'organisation lit par `organizer_race_intelligence`, jamais les tables.
revoke select on public.race_intelligence_runs from authenticated;
revoke select on public.race_intelligence_wave_summaries from authenticated;
revoke select on public.race_intelligence_waypoint_flows from authenticated;
revoke select on public.race_intelligence_cutoff_summaries from authenticated;
revoke select on public.race_intelligence_weather_exposures from authenticated;

-- ============================================================
-- 3. Demander un recalcul
-- ============================================================

/*
 * Une demande par course et par tranche de 10 minutes, disponible à la fin de
 * la tranche : 183 Plans modifiés font un run, pas 183 (§93). Rien pour une
 * course hors pilote, annulée, archivée ou passée depuis plus d'un jour.
 */
create or replace function private.request_race_intelligence(p_race_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_slot bigint := floor(extract(epoch from now()) / 600)::bigint;
  v_key text;
begin
  if p_race_id is null then
    return;
  end if;
  if not exists (
    select 1 from public.races r
    where r.id = p_race_id
      and r.status not in ('cancelled', 'archived')
      and r.start_datetime > now() - interval '1 day'
  ) then
    return;
  end if;
  if not private.race_intelligence_pilot_of_race(p_race_id) then
    return;
  end if;

  v_key := 'race-intelligence.compute:' || p_race_id::text || ':' || v_slot::text;
  insert into private.outbox_events
    (event_type, aggregate_type, aggregate_id, payload, idempotency_key, available_at)
  values (
    'race-intelligence.compute',
    'race',
    p_race_id,
    jsonb_build_object(
      'raceId', p_race_id,
      'requestedMode', 'beta',
      'reason', p_reason,
      'idempotencyKey', v_key
    ),
    v_key,
    to_timestamp((v_slot + 1) * 600)
  )
  on conflict (idempotency_key) do nothing;
end;
$$;

revoke all on function private.request_race_intelligence(uuid, text) from public, anon, authenticated;

create or replace function private.ri_touch_participant_race()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.request_race_intelligence(old.race_id, 'participant.updated');
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.race_id is distinct from old.race_id) then
    perform private.request_race_intelligence(new.race_id, 'participant.imported');
  end if;
  return null;
end;
$$;

create trigger trg_ri_participant_races
after insert or delete or update of race_id, status, start_wave_id, personal_start_datetime
on public.participant_races
for each row execute function private.ri_touch_participant_race();

create or replace function private.ri_touch_race_plan()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_participation uuid := case when tg_op = 'DELETE' then old.participant_race_id else new.participant_race_id end;
begin
  perform private.request_race_intelligence(
    (select pr.race_id from public.participant_races pr where pr.id = v_participation),
    'plan.updated'
  );
  return null;
end;
$$;

create trigger trg_ri_race_plans
after insert or delete or update of status, version on public.race_plans
for each row execute function private.ri_touch_race_plan();

/*
 * Les écoulés d'un Plan vivent dans `plan_waypoints` : un recalcul ne crée
 * pas de nouvelle version de `race_plans`, il réécrit ses points.
 */
create or replace function private.ri_touch_plan_waypoints()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.request_race_intelligence(
    (select pr.race_id
     from public.race_plans rp
     join public.participant_races pr on pr.id = rp.participant_race_id
     where rp.id = (case when tg_op = 'DELETE' then old.race_plan_id else new.race_plan_id end)
       and rp.status = 'active'),
    'plan.updated'
  );
  return null;
end;
$$;

create trigger trg_ri_plan_waypoints
after insert or delete or update of planned_elapsed_seconds, stop_duration_seconds
on public.plan_waypoints
for each row execute function private.ri_touch_plan_waypoints();

create or replace function private.ri_touch_performance_signal()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_participation uuid := case when tg_op = 'DELETE' then old.participant_race_id else new.participant_race_id end;
begin
  perform private.request_race_intelligence(
    (select pr.race_id from public.participant_races pr where pr.id = v_participation),
    'performance.enrichment.updated'
  );
  return null;
end;
$$;

create trigger trg_ri_performance_signals
after insert or delete or update of value, provider, participant_race_id
on private.participant_performance_signals
for each row execute function private.ri_touch_performance_signal();

-- Vagues, points et barrières : la course elle-même.
create or replace function private.ri_touch_race_child()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.request_race_intelligence(
    case when tg_op = 'DELETE' then old.race_id else new.race_id end,
    tg_argv[0]
  );
  return null;
end;
$$;

create trigger trg_ri_race_start_waves
after insert or delete or update of start_datetime, sort_order on public.race_start_waves
for each row execute function private.ri_touch_race_child('start_wave.updated');

create trigger trg_ri_race_waypoints
after insert or delete or update of sort_order, waypoint_type, distance_km on public.race_waypoints
for each row execute function private.ri_touch_race_child('race.course_geometry.updated');

create trigger trg_ri_race_cutoffs
after insert or delete or update of cutoff_datetime, basis, race_waypoint_id on public.race_cutoffs
for each row execute function private.ri_touch_race_child('race.cutoff.updated');

create or replace function private.ri_touch_race()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.request_race_intelligence(new.id, 'race.updated');
  return null;
end;
$$;

create trigger trg_ri_races
after update of start_datetime, timezone, status on public.races
for each row execute function private.ri_touch_race();

revoke all on function private.ri_touch_participant_race() from public, anon, authenticated;
revoke all on function private.ri_touch_race_plan() from public, anon, authenticated;
revoke all on function private.ri_touch_plan_waypoints() from public, anon, authenticated;
revoke all on function private.ri_touch_performance_signal() from public, anon, authenticated;
revoke all on function private.ri_touch_race_child() from public, anon, authenticated;
revoke all on function private.ri_touch_race() from public, anon, authenticated;

/* Chaque nuit : les courses pilotes qui partent dans les 120 jours. */
create or replace function private.refresh_race_intelligence()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_race uuid;
  v_count integer := 0;
begin
  for v_race in
    select r.id
    from public.races r
    join public.editions e on e.id = r.edition_id
    join public.events ev on ev.id = e.event_id
    join private.race_intelligence_pilots p on p.organization_id = ev.organization_id
    where r.status not in ('cancelled', 'archived')
      and r.start_datetime > now() - interval '1 day'
      and r.start_datetime < now() + interval '120 days'
    order by r.id
  loop
    perform private.request_race_intelligence(v_race, 'nightly');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function private.refresh_race_intelligence() from public, anon, authenticated;

select cron.schedule(
  'pluka-race-intelligence',
  '27 3 * * *',
  $$ select private.refresh_race_intelligence() $$
);

-- ============================================================
-- 4. Le dispatcher route `race-intelligence.%` vers `pluka_insights`
-- ============================================================

create or replace function private.dispatch_outbox_events(p_limit integer default 50)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event record;
  v_queue text;
  v_dispatched integer := 0;
begin
  for v_event in
    select id, event_type, payload
    from private.outbox_events
    where status = 'pending' and available_at <= now()
    order by created_at
    limit p_limit
    for update skip locked
  loop
    -- Groupement par domaine, pas une queue par type de job (0002). Toute
    -- redéfinition future doit garder ces lignes : le test pgTAP 23 les
    -- vérifie une à une.
    v_queue := case
      when v_event.event_type like 'gpx.%' then 'pluka_geo'
      -- Le référentiel de parcours nourrit le même prétraitement que le GPX (0025).
      when v_event.event_type like 'course.%' then 'pluka_geo'
      when v_event.event_type like 'source.%' then 'pluka_sources'
      -- §44 : un changement de course descend vers les objets dépendants (0014).
      when v_event.event_type like 'race.%' then 'pluka_plan'
      -- §46 et 0033 : notifications et invitations d'équipe (0015).
      when v_event.event_type like 'email.%' then 'pluka_email'
      -- §28.1 : le webhook de paiement, vérifié et appliqué par le worker (0089).
      when v_event.event_type like 'billing.%' then 'pluka_billing'
      -- WEATHER_CONDITIONS §88 : les prévisions, hors de toute requête (0113).
      when v_event.event_type like 'weather.%' then 'pluka_weather'
      -- RACE_INTELLIGENCE §142 : le calcul agrégé, dans la file prévue en 0002 (0132).
      when v_event.event_type like 'race-intelligence.%' then 'pluka_insights'
      else null
    end;

    if v_queue is null then
      -- Un événement sans destination n'est pas une panne du dispatcher :
      -- il est marqué et laissé visible, plutôt que réessayé en boucle.
      update private.outbox_events
      set status = 'failed',
          attempts = attempts + 1,
          last_error = 'aucune queue pour ' || v_event.event_type
      where id = v_event.id;
      continue;
    end if;

    perform pgmq.send(v_queue, v_event.payload);

    update private.outbox_events
    set status = 'published', published_at = now(), attempts = attempts + 1
    where id = v_event.id;

    v_dispatched := v_dispatched + 1;
  end loop;

  return v_dispatched;
end;
$$;

-- ============================================================
-- 5. Console admin : activer un pilote
-- ============================================================

create or replace function public.race_intelligence_pilot(p_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (
    private.is_pluka_staff()
    or exists (
      select 1 from public.organization_members m
      where m.organization_id = p_organization_id
        and m.user_id = (select auth.uid())
    )
  ) then
    raise exception 'organisation inaccessible' using errcode = '42501';
  end if;

  return (
    select jsonb_build_object('enabled', true, 'enabledAt', p.enabled_at)
    from private.race_intelligence_pilots p
    where p.organization_id = p_organization_id
  ) ;
end;
$$;

comment on function public.race_intelligence_pilot(uuid) is
  'L''organisation est-elle pilote de Race Intelligence bêta (0132) ? null sinon. Équipe PLUKA ou membre.';

create or replace function public.admin_set_race_intelligence_pilot(
  p_organization_id uuid,
  p_enabled boolean
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_race uuid;
begin
  perform private.assert_pluka_admin('race_intelligence.pilot');

  if not exists (select 1 from public.organizations o where o.id = p_organization_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  if p_enabled then
    insert into private.race_intelligence_pilots (organization_id, enabled_by_user_id)
    values (p_organization_id, (select auth.uid()))
    on conflict (organization_id) do nothing;
    if not found then
      return;
    end if;
    perform private.record_audit('race_intelligence.pilot_enable', 'organizations', p_organization_id, null);
    -- Les courses à venir se calculent sans attendre la nuit.
    for v_race in
      select r.id
      from public.races r
      join public.editions e on e.id = r.edition_id
      join public.events ev on ev.id = e.event_id
      where ev.organization_id = p_organization_id
        and r.start_datetime < now() + interval '120 days'
      order by r.id
    loop
      perform private.request_race_intelligence(v_race, 'pilot.enabled');
    end loop;
  else
    delete from private.race_intelligence_pilots where organization_id = p_organization_id;
    if found then
      perform private.record_audit('race_intelligence.pilot_disable', 'organizations', p_organization_id, null);
    end if;
  end if;
end;
$$;

comment on function public.admin_set_race_intelligence_pilot(uuid, boolean) is
  'Active ou retire une organisation pilote de Race Intelligence bêta (0132). Réservé à un pluka_admin ; journalisé.';

revoke all on function public.race_intelligence_pilot(uuid) from public, anon;
grant execute on function public.race_intelligence_pilot(uuid) to authenticated;
revoke all on function public.admin_set_race_intelligence_pilot(uuid, boolean) from public, anon;
grant execute on function public.admin_set_race_intelligence_pilot(uuid, boolean) to authenticated;

-- ============================================================
-- 6. Worker : snapshot d'entrée et écriture d'un run
-- ============================================================

/*
 * Le snapshot d'une course, sans nom, e-mail ni dossard (§13, §114). Le
 * domaine traduit les statuts et résout les départs (§14, §15). `pilot`
 * permet au worker de ne rien calculer pour une organisation retirée entre
 * la demande et le calcul.
 */
create or replace function public.worker_race_intelligence_input(p_race_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'raceId', r.id,
    'timezone', r.timezone,
    'startDatetime', r.start_datetime,
    'status', r.status,
    'pilot', private.race_intelligence_pilot_of_race(r.id),
    'waves', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'sortOrder', w.sort_order, 'startDatetime', w.start_datetime) order by w.id)
      from public.race_start_waves w where w.race_id = r.id), '[]'::jsonb),
    'waypoints', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', wp.id, 'sortOrder', wp.sort_order, 'label', wp.name,
        'distanceKm', wp.distance_km, 'type', wp.waypoint_type) order by wp.id)
      from public.race_waypoints wp where wp.race_id = r.id), '[]'::jsonb),
    'cutoffs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'raceWaypointId', c.race_waypoint_id,
        'cutoffDatetime', c.cutoff_datetime, 'basis', c.basis) order by c.id)
      from public.race_cutoffs c where c.race_id = r.id), '[]'::jsonb),
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'participantRaceId', pr.id,
        'status', pr.status,
        'joined', pr.user_id is not null,
        'startWaveId', pr.start_wave_id,
        'personalStartDatetime', pr.personal_start_datetime) order by pr.id)
      from public.participant_races pr where pr.race_id = r.id), '[]'::jsonb),
    'planAnchors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'participantRaceId', rp.participant_race_id,
        'racePlanId', rp.id,
        'planVersion', rp.version,
        'waypoints', coalesce((
          select jsonb_agg(jsonb_build_object(
            'raceWaypointId', pw.race_waypoint_id,
            'arrivalElapsedSeconds', pw.planned_elapsed_seconds,
            'departureElapsedSeconds', pw.planned_elapsed_seconds + coalesce(pw.stop_duration_seconds, 0))
            order by pw.race_waypoint_id)
          from public.plan_waypoints pw
          where pw.race_plan_id = rp.id and pw.race_waypoint_id is not null), '[]'::jsonb)
      ) order by rp.id)
      from public.race_plans rp
      join public.participant_races pr on pr.id = rp.participant_race_id
      where pr.race_id = r.id and rp.status = 'active'), '[]'::jsonb),
    'performanceSignals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'signalId', s.id,
        'participantRaceId', s.participant_race_id,
        'provider', s.provider,
        'value', s.value,
        'category', s.category) order by s.id)
      from private.participant_performance_signals s
      join public.participant_races pr on pr.id = s.participant_race_id
      where pr.race_id = r.id), '[]'::jsonb)
  )
  from public.races r
  where r.id = p_race_id;
$$;

/*
 * Écrit un run terminé, ses agrégats et ses membres, en une transaction
 * (§186). Le résultat est déjà passé par le PrivacyMask ; les gardes de
 * confidentialité de la base (>= 10 dans les résumés) restent. Si un run
 * identique existe, il est rendu tel quel (§143).
 */
create or replace function public.worker_record_race_intelligence_run(
  p_race_id uuid,
  p_run jsonb,
  p_members jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_existing uuid;
  v_run uuid;
  v_meta jsonb := p_run -> 'metadata';
  v_coverage jsonb := p_run -> 'coverage';
  v_flow jsonb;
  v_bucket jsonb;
begin
  select id into v_existing
  from public.race_intelligence_runs
  where race_id = p_race_id
    and status = 'completed'
    and mode = (v_meta ->> 'mode')::public.race_intelligence_mode
    and input_hash = v_meta ->> 'inputHash'
    and algorithm_version = v_meta ->> 'algorithmVersion'
    and config_version = v_meta ->> 'configVersion'
    and coalesce(calibration_version, '') = coalesce(v_meta ->> 'calibrationVersion', '');
  if v_existing is not null then
    return jsonb_build_object('runId', v_existing, 'created', false);
  end if;

  insert into public.race_intelligence_runs (
    race_id, mode, status, algorithm_version, config_version, calibration_version, input_hash,
    coverage_pct, coverage_label, participant_count, usable_signal_count, pluka_plan_count,
    generic_estimate_count, input_snapshot, readiness, primary_performance_provider,
    peloton, observations, issues, flow_summaries, started_at, completed_at
  ) values (
    p_race_id,
    (v_meta ->> 'mode')::public.race_intelligence_mode,
    'completed',
    v_meta ->> 'algorithmVersion',
    v_meta ->> 'configVersion',
    v_meta ->> 'calibrationVersion',
    v_meta ->> 'inputHash',
    (v_coverage ->> 'coveragePct')::numeric,
    (v_coverage ->> 'coverageLabel')::public.coverage_label,
    (v_coverage ->> 'participantCount')::integer,
    (v_coverage ->> 'usableSignalCount')::integer,
    (v_coverage ->> 'planCount')::integer,
    (v_coverage ->> 'genericCount')::integer,
    coalesce(p_run -> 'inputSnapshot', '{}'::jsonb),
    coalesce(p_run -> 'readiness', '{}'::jsonb) || jsonb_build_object('status', p_run ->> 'status'),
    (v_coverage ->> 'primaryProvider')::public.enrichment_provider,
    p_run -> 'peloton',
    coalesce(p_run -> 'observations', '[]'::jsonb),
    coalesce(p_run -> 'issues', '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'raceWaypointId', f ->> 'raceWaypointId', 'summary', f -> 'summary'))
      from jsonb_array_elements(coalesce(p_run -> 'waypointFlows', '[]'::jsonb)) f
      where f ? 'summary'), '[]'::jsonb),
    (p_run ->> 'startedAt')::timestamptz,
    now()
  )
  returning id into v_run;

  insert into public.race_intelligence_wave_summaries (
    run_id, start_wave_id, participant_count, coverage_pct, dispersion_label, metrics
  )
  select v_run, (w ->> 'startWaveId')::uuid, (w ->> 'participantCount')::integer,
    (w ->> 'coveragePct')::numeric, (w ->> 'dispersionLabel')::public.dispersion_label,
    jsonb_build_object('basis', w -> 'basis', 'usableCount', w -> 'usableCount')
  from jsonb_array_elements(coalesce(p_run -> 'waveSummaries', '[]'::jsonb)) w;

  for v_flow in select * from jsonb_array_elements(coalesce(p_run -> 'waypointFlows', '[]'::jsonb)) loop
    for v_bucket in select * from jsonb_array_elements(v_flow -> 'buckets') loop
      insert into public.race_intelligence_waypoint_flows (
        run_id, race_waypoint_id, time_bucket_start, bucket_minutes, expected_count,
        lower_estimate, upper_estimate, wave_breakdown, modeled_count, coverage_pct
      ) values (
        v_run,
        (v_flow ->> 'raceWaypointId')::uuid,
        (v_bucket ->> 'start')::timestamptz,
        (v_flow ->> 'bucketMinutes')::smallint,
        (v_bucket ->> 'expectedCount')::integer,
        (v_bucket ->> 'lowerEstimate')::integer,
        (v_bucket ->> 'upperEstimate')::integer,
        coalesce(v_bucket -> 'waveBreakdown', '{}'::jsonb),
        (v_flow ->> 'modeledCount')::integer,
        (v_flow ->> 'coveragePct')::numeric
      );
    end loop;
  end loop;

  insert into public.race_intelligence_cutoff_summaries (
    run_id, race_cutoff_id, sensitivity, participant_count, margin_buckets, wave_breakdown
  )
  select v_run, (c ->> 'raceCutoffId')::uuid, (c ->> 'sensitivity')::public.sensitivity_label,
    (c ->> 'participantCount')::integer, c -> 'marginBuckets', coalesce(c -> 'waveBreakdown', '{}'::jsonb)
  from jsonb_array_elements(coalesce(p_run -> 'cutoffSummaries', '[]'::jsonb)) c;

  insert into private.race_intelligence_run_members (
    run_id, participant_race_id, signal_type, race_plan_id, performance_signal_id
  )
  select v_run, (m ->> 'participantRaceId')::uuid, m ->> 'signalType',
    (m ->> 'racePlanId')::uuid, (m ->> 'performanceSignalId')::uuid
  from jsonb_array_elements(coalesce(p_members, '[]'::jsonb)) m;

  return jsonb_build_object('runId', v_run, 'created', true);
exception
  when unique_violation then
    -- Un retry concurrent a écrit le même run : on rend le sien.
    select id into v_existing
    from public.race_intelligence_runs
    where race_id = p_race_id and status = 'completed'
      and input_hash = v_meta ->> 'inputHash'
      and config_version = v_meta ->> 'configVersion';
    return jsonb_build_object('runId', v_existing, 'created', false);
end;
$$;

/* Un calcul échoué laisse une trace ; le dernier run terminé reste affiché (§186). */
create or replace function public.worker_record_race_intelligence_failure(
  p_race_id uuid,
  p_mode public.race_intelligence_mode,
  p_algorithm_version text,
  p_config_version text,
  p_failure_code text
)
returns uuid language sql security definer set search_path = '' as $$
  insert into public.race_intelligence_runs (
    race_id, mode, status, algorithm_version, config_version, failure_code, started_at
  ) values (p_race_id, p_mode, 'failed', p_algorithm_version, p_config_version, p_failure_code, now())
  returning id;
$$;

revoke all on function public.worker_race_intelligence_input(uuid) from public, anon, authenticated;
revoke all on function public.worker_record_race_intelligence_run(uuid, jsonb, jsonb)
  from public, anon, authenticated;
revoke all on function public.worker_record_race_intelligence_failure(
  uuid, public.race_intelligence_mode, text, text, text) from public, anon, authenticated;
grant execute on function public.worker_race_intelligence_input(uuid) to service_role;
grant execute on function public.worker_record_race_intelligence_run(uuid, jsonb, jsonb) to service_role;
grant execute on function public.worker_record_race_intelligence_failure(
  uuid, public.race_intelligence_mode, text, text, text) to service_role;

-- ============================================================
-- 7. Lecture organisateur
-- ============================================================

/*
 * La lecture sûre d'une course (03 §74, RACE_INTELLIGENCE §189) :
 * membre de l'organisation (viewer et plus) ou équipe PLUKA ; organisation
 * pilote ; dernier run terminé en bêta ou production — jamais un run demo.
 * Les noms des points et des vagues viennent de la course, pas du run. Aucun
 * identifiant de participant n'existe dans ces tables.
 */
create or replace function public.organizer_race_intelligence(p_race_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_run public.race_intelligence_runs%rowtype;
  v_failed_at timestamptz;
begin
  if not (private.user_can_manage_race(p_race_id, 'viewer') or private.is_pluka_staff()) then
    raise exception 'course inaccessible' using errcode = '42501';
  end if;

  if not private.race_intelligence_pilot_of_race(p_race_id) then
    return jsonb_build_object('state', 'not_pilot');
  end if;

  select * into v_run
  from public.race_intelligence_runs
  where race_id = p_race_id and status = 'completed' and mode in ('beta', 'production')
  order by completed_at desc, id
  limit 1;

  select max(created_at) into v_failed_at
  from public.race_intelligence_runs
  where race_id = p_race_id and status = 'failed'
    and (v_run.id is null or created_at > v_run.completed_at);

  if v_run.id is null then
    return jsonb_build_object('state', 'pending', 'failedAt', v_failed_at);
  end if;

  return jsonb_build_object(
    'state', 'ready',
    'failedAt', v_failed_at,
    'run', jsonb_build_object(
      'completedAt', v_run.completed_at,
      'mode', v_run.mode,
      'algorithmVersion', v_run.algorithm_version,
      'configVersion', v_run.config_version,
      'calibrationVersion', v_run.calibration_version,
      'coveragePct', v_run.coverage_pct,
      'coverageLabel', v_run.coverage_label,
      'participantCount', v_run.participant_count,
      'usableSignalCount', v_run.usable_signal_count,
      'planCount', v_run.pluka_plan_count,
      'genericCount', v_run.generic_estimate_count,
      'readiness', v_run.readiness,
      'inputSnapshot', v_run.input_snapshot,
      'peloton', v_run.peloton,
      'observations', v_run.observations
    ),
    'waves', coalesce((
      select jsonb_agg(jsonb_build_object(
        'startWaveId', ws.start_wave_id,
        'name', w.name,
        'startDatetime', w.start_datetime,
        'participantCount', ws.participant_count,
        'coveragePct', ws.coverage_pct,
        'dispersionLabel', ws.dispersion_label,
        'basis', ws.metrics -> 'basis') order by w.sort_order, w.id)
      from public.race_intelligence_wave_summaries ws
      join public.race_start_waves w on w.id = ws.start_wave_id
      where ws.run_id = v_run.id and ws.participant_count >= 10), '[]'::jsonb),
    'flows', coalesce((
      select jsonb_agg(flow order by flow ->> 'sortOrder', flow ->> 'raceWaypointId')
      from (
        select jsonb_build_object(
          'raceWaypointId', wp.id,
          'name', wp.name,
          'type', wp.waypoint_type,
          'distanceKm', wp.distance_km,
          'sortOrder', lpad(wp.sort_order::text, 5, '0'),
          'modeledCount', max(f.modeled_count),
          'coveragePct', max(f.coverage_pct),
          'bucketMinutes', max(f.bucket_minutes),
          'summary', (
            select s -> 'summary' from jsonb_array_elements(v_run.flow_summaries) s
            where s ->> 'raceWaypointId' = wp.id::text limit 1),
          'buckets', jsonb_agg(jsonb_build_object(
            'start', f.time_bucket_start,
            'expectedCount', f.expected_count,
            'lowerEstimate', f.lower_estimate,
            'upperEstimate', f.upper_estimate) order by f.time_bucket_start)
        ) as flow
        from public.race_intelligence_waypoint_flows f
        join public.race_waypoints wp on wp.id = f.race_waypoint_id
        where f.run_id = v_run.id
        group by wp.id
      ) flows), '[]'::jsonb),
    'cutoffs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'raceCutoffId', c.id,
        'raceWaypointId', c.race_waypoint_id,
        'waypointName', wp.name,
        'cutoffDatetime', c.cutoff_datetime,
        'basis', c.basis,
        'sensitivity', cs.sensitivity,
        'participantCount', cs.participant_count,
        'marginBuckets', cs.margin_buckets,
        'waves', coalesce((
          select jsonb_agg(jsonb_build_object(
            'startWaveId', w.id, 'name', w.name,
            'lowMarginPct', (cs.wave_breakdown -> w.id::text ->> 'lowMarginPct')::numeric,
            'sensitivity', cs.wave_breakdown -> w.id::text ->> 'sensitivity') order by w.sort_order, w.id)
          from public.race_start_waves w
          where w.race_id = p_race_id
            and cs.wave_breakdown ? w.id::text
            and (cs.wave_breakdown -> w.id::text ->> 'participantCount')::integer >= 10), '[]'::jsonb)
      ) order by wp.sort_order, c.id)
      from public.race_intelligence_cutoff_summaries cs
      join public.race_cutoffs c on c.id = cs.race_cutoff_id
      join public.race_waypoints wp on wp.id = c.race_waypoint_id
      where cs.run_id = v_run.id and cs.participant_count >= 10), '[]'::jsonb)
  );
end;
$$;

comment on function public.organizer_race_intelligence(uuid) is
  'Race Intelligence d''une course, pour son organisation pilote (0132) : dernier run bêta, agrégats sûrs, noms des points et des vagues.';

revoke all on function public.organizer_race_intelligence(uuid) from public, anon;
grant execute on function public.organizer_race_intelligence(uuid) to authenticated;

commit;
