-- PLUKA V1 — File des courses demandées et avis « ta fiche est prête »
-- File target: supabase/migrations/0167_race_request_queue.sql
-- Référence : 00_PRODUCT_SPEC §4.2 · 03_PRIVACY_RLS §18.1 · migration 0166
--
-- POURQUOI
--
-- 0166 laisse le coureur demander une course ; personne ne voyait encore la
-- demande, et rien ne le prévenait quand la fiche était là. Décision du
-- 2026-12-16 : une file dans l'administration, et un e-mail au coureur quand
-- l'équipe rattache sa demande à une fiche publiée.
--
-- 1. `admin_list_race_requests` : les demandes regroupées par course — une
--    entrée du catalogue, ou un nom saisi, replié comme la recherche. Un
--    nombre de demandes, jamais un nom de coureur.
-- 2. `admin_resolve_race_requests` : la fiche est publiée. Les demandes en
--    attente du groupe passent `ready`, l'entrée du catalogue est rattachée à
--    l'événement, et chaque coureur reçoit un avis par l'outbox.
-- 3. `admin_decline_race_requests` : PLUKA ne prépare pas cette course. Les
--    demandes passent `declined`, sans e-mail — Ma saison le dit.
-- 4. `private.race_request_notices` et les trois fonctions `worker_*` : l'avis,
--    réclamé, envoyé, ou mis en échec, comme les avis de la Communauté (0119).

begin;

-- ============================================================
-- 01. Le groupe d'une demande
-- ============================================================

-- `catalogue:<id>` pour une course du catalogue, `name:<clé>` pour une course
-- saisie : deux coureurs qui écrivent « Trail des Gônes » et « trail des
-- gones » demandent la même course.
create function private.race_request_group(p_entry_id uuid, p_requested_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_entry_id is not null then 'catalogue:' || p_entry_id::text
    else 'name:' || public.race_search_key(p_requested_name)
  end;
$$;

revoke all on function private.race_request_group(uuid, text) from public, anon, authenticated;

-- ============================================================
-- 02. Les avis
-- ============================================================

create table private.race_request_notices (
  id uuid primary key default gen_random_uuid(),
  race_request_id uuid not null references public.race_requests(id) on delete cascade,
  status text not null default 'pending'
    constraint race_request_notices_status
      check (status in ('pending', 'sent', 'failed', 'cancelled')),
  attempts integer not null default 0
    constraint race_request_notices_attempts check (attempts >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

comment on table private.race_request_notices is
  'Un e-mail au coureur dont la course demandee a sa fiche (0167). Ni nom ni adresse : le worker les lit au moment d''envoyer.';

create unique index ux_race_request_notices_request
  on private.race_request_notices (race_request_id);

revoke all on table private.race_request_notices from public, anon, authenticated;

-- ============================================================
-- 03. Administration
-- ============================================================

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
  event_name text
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
      -- Le nom saisi le plus ancien représente le groupe : c'est le premier
      -- coureur qui a nommé la course.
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
    coalesce(c.website_url, g.requested_website),
    g.total,
    g.first_at,
    g.last_at,
    g.linked_event,
    e.name
  from grouped g
  left join public.race_catalogue_entries c on c.id = g.entry_id
  left join public.events e on e.id = g.linked_event
  order by g.total desc, g.first_at;
end;
$$;

-- Le rattachement exige un événement publié : le lien de l'e-mail mène à une
-- recherche qui doit le trouver. Une demande déjà traitée ne bouge plus.
create function public.admin_resolve_race_requests(p_group_key text, p_event_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_entry uuid;
  v_count integer;
begin
  perform private.assert_pluka_admin('admin_resolve_race_requests');

  if not exists (
    select 1 from public.events e where e.id = p_event_id and e.status = 'published'
  ) then
    raise exception 'evenement introuvable ou non publie' using errcode = '55000';
  end if;

  if p_group_key like 'catalogue:%' then
    v_entry := substring(p_group_key from 11)::uuid;
    update public.race_catalogue_entries c
    set event_id = p_event_id
    where c.id = v_entry;
  end if;

  with resolved as (
    update public.race_requests r
    set status = 'ready', event_id = p_event_id, updated_at = now()
    where r.status = 'pending'
      and private.race_request_group(r.catalogue_entry_id, r.requested_name) = p_group_key
    returning r.id
  ),
  notices as (
    insert into private.race_request_notices (race_request_id)
    select id from resolved
    on conflict (race_request_id) do nothing
    returning id, race_request_id
  ),
  queued as (
    insert into private.outbox_events
      (event_type, aggregate_type, aggregate_id, payload, idempotency_key)
    select
      'email.race_request_ready',
      'race_request',
      n.race_request_id,
      jsonb_build_object('raceRequestNoticeId', n.id),
      'email.race_request_ready:' || n.id::text
    from notices n
    returning 1
  )
  select count(*)::integer into v_count from resolved;

  if v_count = 0 then
    raise exception 'aucune demande en attente pour cette course' using errcode = 'P0002';
  end if;

  perform private.record_audit(
    'race_request.resolve',
    'events',
    p_event_id,
    jsonb_build_object('group', p_group_key, 'requests', v_count)
  );

  return v_count;
end;
$$;

create function public.admin_decline_race_requests(p_group_key text)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.assert_pluka_admin('admin_decline_race_requests');

  update public.race_requests r
  set status = 'declined', updated_at = now()
  where r.status = 'pending'
    and private.race_request_group(r.catalogue_entry_id, r.requested_name) = p_group_key;
  get diagnostics v_count = row_count;

  if v_count = 0 then
    raise exception 'aucune demande en attente pour cette course' using errcode = 'P0002';
  end if;

  perform private.record_audit(
    'race_request.decline',
    'race_requests',
    null,
    jsonb_build_object('group', p_group_key, 'requests', v_count)
  );

  return v_count;
end;
$$;

revoke all on function public.admin_list_race_requests(text) from public, anon;
revoke all on function public.admin_resolve_race_requests(text, uuid) from public, anon;
revoke all on function public.admin_decline_race_requests(text) from public, anon;
grant execute on function public.admin_list_race_requests(text) to authenticated;
grant execute on function public.admin_resolve_race_requests(text, uuid) to authenticated;
grant execute on function public.admin_decline_race_requests(text) to authenticated;

-- ============================================================
-- 04. L'envoi, par le worker
-- ============================================================

-- Une demande revenue en arrière entre-temps annule l'avis. Le nom de la
-- course et de l'événement se lisent ici, au dernier moment.
create function public.worker_claim_race_request_notice(p_notice_id uuid)
returns table (
  sendable boolean,
  recipient_email text,
  first_name text,
  race_name text,
  event_name text,
  attempt integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_notice private.race_request_notices%rowtype;
  v_request public.race_requests%rowtype;
begin
  select * into v_notice from private.race_request_notices n
  where n.id = p_notice_id for update;

  if not found or v_notice.status <> 'pending' then
    return query select false, null::text, null::text, null::text, null::text, 0;
    return;
  end if;

  select * into v_request from public.race_requests r where r.id = v_notice.race_request_id;

  if v_request.status is distinct from 'ready' or v_request.event_id is null then
    update private.race_request_notices n set status = 'cancelled' where n.id = p_notice_id;
    return query select false, null::text, null::text, null::text, null::text, 0;
    return;
  end if;

  update private.race_request_notices n
  set attempts = n.attempts + 1
  where n.id = p_notice_id;

  return query select
    u.email is not null,
    u.email::text,
    u.first_name,
    coalesce(c.name, v_request.requested_name),
    e.name,
    v_notice.attempts + 1
  from public.users u
  join public.events e on e.id = v_request.event_id
  left join public.race_catalogue_entries c on c.id = v_request.catalogue_entry_id
  where u.id = v_request.user_id;
end;
$$;

create function public.worker_complete_race_request_notice(p_notice_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.race_request_notices n
  set status = 'sent', sent_at = now(), last_error = null
  where n.id = p_notice_id and n.status = 'pending';
$$;

create function public.worker_fail_race_request_notice(
  p_notice_id uuid, p_error text, p_abandon boolean
)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.race_request_notices n
  set last_error = left(p_error, 500),
      status = case when p_abandon then 'failed' else 'pending' end
  where n.id = p_notice_id and n.status = 'pending';
$$;

revoke all on function public.worker_claim_race_request_notice(uuid) from public, anon, authenticated;
revoke all on function public.worker_complete_race_request_notice(uuid) from public, anon, authenticated;
revoke all on function public.worker_fail_race_request_notice(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.worker_claim_race_request_notice(uuid) to service_role;
grant execute on function public.worker_complete_race_request_notice(uuid) to service_role;
grant execute on function public.worker_fail_race_request_notice(uuid, text, boolean) to service_role;

commit;
