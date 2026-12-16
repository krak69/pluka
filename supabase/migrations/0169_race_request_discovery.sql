-- PLUKA V1 — Découverte assistée d'une course demandée
-- File target: supabase/migrations/0169_race_request_discovery.sql
-- Référence : SOURCES_EXTRACTION §11.2 · 00_PRODUCT_SPEC §4.2 · 0167 · 0168
--
-- POURQUOI
--
-- 0168 donne à chaque course demandée sa fiche à valider, préremplie avec ce
-- que le catalogue sait. L'édition et les épreuves restent à saisir. Décision
-- du 2026-12-16 : l'IA lit le site officiel et PROPOSE l'édition à venir et
-- ses épreuves, chaque valeur avec la phrase qui la prouve. Elle ne crée et ne
-- publie rien : la proposition préremplit la fiche, l'équipe la relit.
--
-- CE QUE FAIT CETTE MIGRATION
--
-- 1. `private.race_request_discoveries` : une découverte par course demandée
--    — reportée, en file, en cours, faite, en échec, remplacée.
-- 2. Le déclenchement : à la première demande d'une course qui a un site
--    (déclencheur sur `race_requests`). Au plus 20 par jour pour toute la
--    plateforme (jour de Paris) ; au-delà, la découverte attend, et une tâche
--    horaire la relance dans la limite du jour suivant.
-- 3. `admin_launch_race_discovery` : relancer à la main, ou donner le site
--    d'une course qui n'en avait pas. Hors plafond, journalisé.
-- 4. `admin_get_race_discovery` : la dernière découverte d'une course, pour
--    la fiche à valider. `admin_list_race_requests` rend son état.
-- 5. Trois fonctions `worker_*` : réclamer, terminer, mettre en échec.
--
-- La découverte ne reçoit que le nom de la course et l'adresse du site :
-- jamais un coureur (§11.2).

begin;

-- ============================================================
-- 01. Les découvertes
-- ============================================================

create table private.race_request_discoveries (
  id uuid primary key default gen_random_uuid(),
  group_key text not null
    constraint race_request_discoveries_group check (group_key ~ '^(catalogue|name):.+$'),
  site_url text not null
    constraint race_request_discoveries_site check (site_url ~* '^https?://[^\s]+$'),
  status text not null
    constraint race_request_discoveries_status
      check (status in ('deferred', 'queued', 'running', 'done', 'failed', 'superseded')),
  -- Nul : lancée par la première demande ; sinon, l'administrateur qui l'a lancée.
  launched_by uuid references auth.users(id) on delete set null,
  proposal jsonb,
  model text,
  prompt_version text,
  input_hash text,
  pages_read smallint constraint race_request_discoveries_pages check (pages_read between 0 and 6),
  error_code text,
  attempts integer not null default 0 constraint race_request_discoveries_attempts check (attempts >= 0),
  created_at timestamptz not null default now(),
  queued_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  constraint race_request_discoveries_done check (status <> 'done' or proposal is not null)
);

comment on table private.race_request_discoveries is
  'Proposition IA d''edition et d''epreuves pour une course demandee (0169). A verifier ; ne cree rien.';

-- Une seule découverte vivante par course : une deuxième demande ne relance rien.
create unique index ux_race_request_discoveries_live
  on private.race_request_discoveries (group_key)
  where status in ('deferred', 'queued', 'running', 'done');

create index ix_race_request_discoveries_queued_at
  on private.race_request_discoveries (queued_at)
  where queued_at is not null;

create index ix_race_request_discoveries_deferred
  on private.race_request_discoveries (created_at)
  where status = 'deferred';

revoke all on table private.race_request_discoveries from public, anon, authenticated;

-- Le plafond du jour : 20 découvertes mises en file depuis minuit à Paris
-- (confirmé le 2026-12-16).
create function private.race_discovery_daily_left()
returns integer
language sql
stable
set search_path = ''
as $$
  select greatest(0, 20 - count(*)::integer)
  from private.race_request_discoveries d
  where d.queued_at >= ((now() at time zone 'Europe/Paris')::date::timestamp at time zone 'Europe/Paris')
    and d.launched_by is null;
$$;

revoke all on function private.race_discovery_daily_left() from public, anon, authenticated;

-- Mettre une découverte dans la file : outbox `source.propose`, file
-- `pluka_sources` (routage 0034 sur le préfixe `source.`).
create function private.queue_race_discovery(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_key text := 'source.propose:' || p_id::text;
begin
  update private.race_request_discoveries
  set status = 'queued', queued_at = now()
  where id = p_id;

  insert into private.outbox_events (event_type, aggregate_type, aggregate_id, payload, idempotency_key)
  values (
    'source.propose',
    'race_request_discovery',
    p_id,
    jsonb_build_object('raceDiscoveryId', p_id, 'idempotencyKey', v_key),
    v_key
  )
  on conflict do nothing;
end;
$$;

revoke all on function private.queue_race_discovery(uuid) from public, anon, authenticated;

-- ============================================================
-- 02. Le déclenchement à la première demande
-- ============================================================

create function private.start_race_discovery_on_request()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_group text := private.race_request_group(new.catalogue_entry_id, new.requested_name);
  v_site text;
  v_id uuid;
begin
  select coalesce(c.website_url, new.requested_website) into v_site
  from (select 1) one
  left join public.race_catalogue_entries c on c.id = new.catalogue_entry_id;

  -- Sans site, la découverte attend que l'administrateur en donne un.
  if v_site is null then
    return new;
  end if;

  -- Deux demandes simultanées de la même course n'en lancent qu'une.
  perform pg_advisory_xact_lock(hashtext('race_discovery:' || v_group));

  if exists (
    select 1 from private.race_request_discoveries d
    where d.group_key = v_group
  ) then
    return new;
  end if;

  insert into private.race_request_discoveries (group_key, site_url, status)
  values (v_group, v_site, 'deferred')
  returning id into v_id;

  if private.race_discovery_daily_left() > 0 then
    perform private.queue_race_discovery(v_id);
  end if;

  return new;
end;
$$;

revoke all on function private.start_race_discovery_on_request() from public, anon, authenticated;

create trigger race_requests_start_discovery
  after insert on public.race_requests
  for each row
  when (new.status = 'pending')
  execute function private.start_race_discovery_on_request();

-- Les découvertes reportées partent dans la limite du jour, les plus
-- anciennes d'abord. Appelée chaque heure.
create function private.release_deferred_race_discoveries()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_left integer;
  v_id uuid;
  v_count integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('race_discovery:release'));
  v_left := private.race_discovery_daily_left();

  for v_id in
    select d.id from private.race_request_discoveries d
    where d.status = 'deferred'
      -- Une course déjà rattachée ou refusée n'a plus besoin de proposition.
      and exists (
        select 1 from public.race_requests r
        where r.status = 'pending'
          and private.race_request_group(r.catalogue_entry_id, r.requested_name) = d.group_key
      )
    order by d.created_at
    limit v_left
  loop
    perform private.queue_race_discovery(v_id);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function private.release_deferred_race_discoveries() from public, anon, authenticated;

select cron.schedule(
  'pluka-race-discoveries-release',
  '7 * * * *',
  $$ select private.release_deferred_race_discoveries() $$
);

-- ============================================================
-- 03. Administration
-- ============================================================

-- Relancer, ou lancer avec le site que l'administrateur donne. Hors plafond :
-- c'est un geste humain, un par course.
create function public.admin_launch_race_discovery(p_group_key text, p_site_url text default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_site text := nullif(btrim(p_site_url), '');
  v_id uuid;
begin
  perform private.assert_pluka_admin('admin_launch_race_discovery');

  if p_group_key is null or p_group_key !~ '^(catalogue|name):.+$' then
    raise exception 'course demandee inconnue' using errcode = '22023';
  end if;
  if v_site is not null and v_site !~* '^https?://[^\s]+$' then
    raise exception 'adresse de site invalide' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('race_discovery:' || p_group_key));

  if not exists (
    select 1 from public.race_requests r
    where r.status = 'pending'
      and private.race_request_group(r.catalogue_entry_id, r.requested_name) = p_group_key
  ) then
    raise exception 'aucune demande en attente pour cette course' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from private.race_request_discoveries d
    where d.group_key = p_group_key and d.status in ('queued', 'running')
  ) then
    raise exception 'une lecture du site est deja en cours' using errcode = '55000';
  end if;

  if v_site is null then
    select coalesce(
      (select d.site_url from private.race_request_discoveries d
       where d.group_key = p_group_key order by d.created_at desc limit 1),
      (select c.website_url from public.race_catalogue_entries c
       where p_group_key = 'catalogue:' || c.id::text),
      (select r.requested_website from public.race_requests r
       where r.requested_website is not null
         and private.race_request_group(r.catalogue_entry_id, r.requested_name) = p_group_key
       order by r.created_at limit 1)
    ) into v_site;
  end if;

  if v_site is null then
    raise exception 'cette course n''a pas de site officiel' using errcode = '55000';
  end if;

  update private.race_request_discoveries
  set status = 'superseded'
  where group_key = p_group_key and status in ('deferred', 'done');

  insert into private.race_request_discoveries (group_key, site_url, status, launched_by)
  values (p_group_key, v_site, 'deferred', auth.uid())
  returning id into v_id;

  perform private.queue_race_discovery(v_id);

  perform private.record_audit(
    'race_request.discover',
    'race_request_discoveries',
    v_id,
    jsonb_build_object('group', p_group_key, 'host', substring(v_site from '^https?://([^/]+)'))
  );

  return v_id;
end;
$$;

-- La dernière découverte d'une course : la proposition, et d'où elle vient.
create function public.admin_get_race_discovery(p_group_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_pluka_admin('admin_get_race_discovery');

  return (
    select jsonb_build_object(
      'discoveryId', d.id,
      'status', d.status,
      'siteUrl', d.site_url,
      'proposal', d.proposal,
      'model', d.model,
      'promptVersion', d.prompt_version,
      'pagesRead', d.pages_read,
      'errorCode', d.error_code,
      'finishedAt', d.finished_at
    )
    from private.race_request_discoveries d
    where d.group_key = p_group_key and d.status <> 'superseded'
    order by d.created_at desc
    limit 1
  );
end;
$$;

drop function public.admin_list_race_requests(text);

create function public.admin_list_race_requests(p_status text default 'pending')
returns table (
  group_key text,
  catalogue_entry_id uuid,
  name text,
  city text,
  country_code char(2),
  month smallint,
  website_url text,
  requests bigint,
  first_requested_at timestamptz,
  last_requested_at timestamptz,
  event_id uuid,
  event_name text,
  draft_event_id uuid,
  draft_event_name text,
  draft_event_status text,
  discovery_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_pluka_admin('admin_list_race_requests');

  if p_status not in ('pending', 'ready', 'declined') then
    raise exception 'etat de demande inconnu' using errcode = '22023';
  end if;

  return query
  with grouped as (
    select
      private.race_request_group(r.catalogue_entry_id, r.requested_name) as key,
      r.catalogue_entry_id as entry_id,
      (array_agg(r.requested_name order by r.created_at))[1] as requested_name,
      (array_agg(r.requested_website order by r.created_at)
        filter (where r.requested_website is not null))[1] as requested_website,
      (array_agg(extract(month from r.requested_month)::smallint order by r.created_at)
        filter (where r.requested_month is not null))[1] as requested_month,
      count(*) as total,
      min(r.created_at) as first_at,
      max(r.created_at) as last_at,
      (array_agg(r.event_id order by r.updated_at desc)
        filter (where r.event_id is not null))[1] as linked_event
    from public.race_requests r
    where r.status = p_status
    group by 1, 2
  )
  select
    g.key,
    g.entry_id,
    coalesce(c.name, g.requested_name, 'Course'),
    c.city,
    c.country_code,
    coalesce(g.requested_month, c.usual_month),
    coalesce(c.website_url, g.requested_website,
      (select d2.site_url from private.race_request_discoveries d2
       where d2.group_key = g.key order by d2.created_at desc limit 1)),
    g.total,
    g.first_at,
    g.last_at,
    g.linked_event,
    e.name,
    d.event_id,
    de.name,
    de.status::text,
    (select rd.status from private.race_request_discoveries rd
     where rd.group_key = g.key and rd.status <> 'superseded'
     order by rd.created_at desc limit 1)
  from grouped g
  left join public.race_catalogue_entries c on c.id = g.entry_id
  left join public.events e on e.id = g.linked_event
  left join private.race_request_drafts d on d.group_key = g.key
  left join public.events de on de.id = d.event_id
  order by g.total desc, g.first_at;
end;
$$;

-- ============================================================
-- 04. Le worker
-- ============================================================

-- Compare-and-set : une découverte terminée, remplacée ou déjà prise rend nul.
create function public.worker_begin_race_discovery(p_discovery_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row private.race_request_discoveries;
  v_name text;
begin
  update private.race_request_discoveries d
  set status = 'running', started_at = now(), attempts = d.attempts + 1
  where d.id = p_discovery_id and d.status in ('queued', 'running')
  returning d.* into v_row;

  if not found then
    return null;
  end if;

  -- Le nom de la course, rien d'autre : la découverte ne reçoit aucun coureur.
  select coalesce(c.name, (
    select r.requested_name from public.race_requests r
    where private.race_request_group(r.catalogue_entry_id, r.requested_name) = v_row.group_key
    order by r.created_at limit 1))
  into v_name
  from (select 1) one
  left join public.race_catalogue_entries c on v_row.group_key = 'catalogue:' || c.id::text;

  return jsonb_build_object('siteUrl', v_row.site_url, 'raceName', coalesce(v_name, 'Course'));
end;
$$;

create function public.worker_complete_race_discovery(
  p_discovery_id uuid,
  p_proposal jsonb,
  p_model text,
  p_prompt_version text,
  p_input_hash text,
  p_pages_read smallint
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_proposal is null or jsonb_typeof(p_proposal) <> 'object' then
    raise exception 'proposition attendue' using errcode = '22023';
  end if;

  update private.race_request_discoveries
  set status = 'done',
      proposal = p_proposal,
      model = p_model,
      prompt_version = p_prompt_version,
      input_hash = p_input_hash,
      pages_read = p_pages_read,
      error_code = null,
      finished_at = now()
  where id = p_discovery_id and status = 'running';
end;
$$;

create function public.worker_fail_race_discovery(p_discovery_id uuid, p_error_code text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update private.race_request_discoveries
  set status = 'failed', error_code = left(p_error_code, 80), finished_at = now()
  where id = p_discovery_id and status in ('queued', 'running');
end;
$$;

revoke all on function public.admin_launch_race_discovery(text, text) from public, anon;
revoke all on function public.admin_get_race_discovery(text) from public, anon;
revoke all on function public.admin_list_race_requests(text) from public, anon;
grant execute on function public.admin_launch_race_discovery(text, text) to authenticated;
grant execute on function public.admin_get_race_discovery(text) to authenticated;
grant execute on function public.admin_list_race_requests(text) to authenticated;

revoke all on function public.worker_begin_race_discovery(uuid) from public, anon, authenticated;
revoke all on function public.worker_complete_race_discovery(uuid, jsonb, text, text, text, smallint)
  from public, anon, authenticated;
revoke all on function public.worker_fail_race_discovery(uuid, text) from public, anon, authenticated;
grant execute on function public.worker_begin_race_discovery(uuid) to service_role;
grant execute on function public.worker_complete_race_discovery(uuid, jsonb, text, text, text, smallint)
  to service_role;
grant execute on function public.worker_fail_race_discovery(uuid, text) to service_role;

commit;
