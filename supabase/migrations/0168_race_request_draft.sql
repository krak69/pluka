-- PLUKA V1 — Fiche à valider d'une course demandée
-- File target: supabase/migrations/0168_race_request_draft.sql
-- Référence : SOURCES_EXTRACTION §11.2 « Fiche à valider » · 00_PRODUCT_SPEC §4.2 · 0167
--
-- POURQUOI
--
-- 0167 rattache une course demandée à une fiche publiée ; encore fallait-il
-- créer cette fiche à la main, par le formulaire de création, en ressaisissant
-- ce que PLUKA savait déjà. Décision du 2026-12-16 : chaque course demandée a
-- sa fiche à valider, préremplie, et un seul geste crée l'événement, l'édition
-- et les épreuves en brouillon.
--
-- CE QUE FAIT CETTE MIGRATION
--
-- 1. `private.race_request_drafts` : la fiche en brouillon créée pour un
--    groupe de demandes. Une par groupe ; supprimée avec l'événement.
-- 2. `admin_create_event_for_race_request` : la création classique
--    (`admin_create_event`, mêmes contrôles), plus le lien au groupe, dans la
--    même transaction. Le pays vient du catalogue : le formulaire ne le porte pas.
-- 3. `admin_list_race_requests` rend aussi la fiche en brouillon du groupe.
--
-- Rien ne change pour le coureur : sa demande reste « en préparation » jusqu'au
-- rattachement à la fiche publiée (0167), qui seul envoie l'e-mail.

begin;

-- ============================================================
-- 01. Le lien groupe → fiche en brouillon
-- ============================================================

create table private.race_request_drafts (
  group_key text primary key
    constraint race_request_drafts_group check (group_key ~ '^(catalogue|name):.+$'),
  event_id uuid not null references public.events(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table private.race_request_drafts is
  'La fiche creee depuis une course demandee (0168). Lue par la file de l''administration ; jamais par le coureur.';

create index ix_race_request_drafts_event on private.race_request_drafts (event_id);

revoke all on table private.race_request_drafts from public, anon, authenticated;

-- ============================================================
-- 02. Créer la fiche depuis la demande
-- ============================================================

create function public.admin_create_event_for_race_request(p_group_key text, p_payload jsonb)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_entry uuid;
  v_country char(2);
begin
  perform private.assert_pluka_admin('admin_create_event_for_race_request');

  if p_group_key is null or p_group_key !~ '^(catalogue|name):.+$' then
    raise exception 'course demandee inconnue' using errcode = '22023';
  end if;

  -- Une seule fiche par course : un double clic, ou deux personnes en même
  -- temps, ne créent pas deux événements.
  perform pg_advisory_xact_lock(hashtext('race_request_draft:' || p_group_key));

  if not exists (
    select 1 from public.race_requests r
    where r.status = 'pending'
      and private.race_request_group(r.catalogue_entry_id, r.requested_name) = p_group_key
  ) then
    raise exception 'aucune demande en attente pour cette course' using errcode = 'P0002';
  end if;

  if exists (select 1 from private.race_request_drafts d where d.group_key = p_group_key) then
    raise exception 'cette course a deja sa fiche' using errcode = '55000';
  end if;

  v_event_id := public.admin_create_event(p_payload);

  if p_group_key like 'catalogue:%' then
    v_entry := nullif(substr(p_group_key, length('catalogue:') + 1), '')::uuid;
    select c.country_code into v_country
    from public.race_catalogue_entries c where c.id = v_entry;

    if v_country is not null then
      update public.events e set country_code = v_country
      where e.id = v_event_id and e.country_code is null;
    end if;
  end if;

  insert into private.race_request_drafts (group_key, event_id, created_by)
  values (p_group_key, v_event_id, auth.uid());

  perform private.record_audit(
    'race_request.draft',
    'events',
    v_event_id,
    jsonb_build_object('group', p_group_key)
  );

  return v_event_id;
end;
$$;

-- ============================================================
-- 03. La file rend la fiche en brouillon
-- ============================================================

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
  draft_event_status text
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
    coalesce(c.website_url, g.requested_website),
    g.total,
    g.first_at,
    g.last_at,
    g.linked_event,
    e.name,
    d.event_id,
    de.name,
    de.status::text
  from grouped g
  left join public.race_catalogue_entries c on c.id = g.entry_id
  left join public.events e on e.id = g.linked_event
  left join private.race_request_drafts d on d.group_key = g.key
  left join public.events de on de.id = d.event_id
  order by g.total desc, g.first_at;
end;
$$;

revoke all on function public.admin_create_event_for_race_request(text, jsonb) from public, anon;
revoke all on function public.admin_list_race_requests(text) from public, anon;
grant execute on function public.admin_create_event_for_race_request(text, jsonb) to authenticated;
grant execute on function public.admin_list_race_requests(text) to authenticated;

commit;
