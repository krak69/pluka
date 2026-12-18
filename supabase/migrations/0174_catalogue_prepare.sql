-- PLUKA — Préparer une fiche depuis le catalogue (0174)
-- Référence : SOURCES_EXTRACTION §11.2 (décision du 2026-12-18) · 02_DATA_MODEL §6.10
--
-- L'administrateur prépare la fiche d'une course du catalogue sans attendre
-- qu'un coureur la demande : la lecture du site et la fiche à valider, déjà
-- ouvertes aux courses demandées (0168, 0169, 0172), acceptent aussi
-- `catalogue:<id>` tant que l'entrée n'a pas de fiche. Rien d'autre ne change :
-- lancement à la main, journalisé ; création en brouillon par un geste humain.
-- La liste du catalogue rend la fiche en brouillon liée et l'état de la
-- dernière lecture, pour suivre la préparation depuis le catalogue ; elle lit
-- aussi une seule entrée (`p_entry_id`), pour la fiche à valider. À sa
-- publication, la fiche d'une course du catalogue s'y relie : la recherche du
-- coureur montre alors l'événement, demandé ou préparé à l'avance.

begin;

-- ============================================================
-- 01. Une course du catalogue préparable
-- ============================================================

create function private.catalogue_entry_preparable(p_group_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_group_key ~ '^catalogue:[0-9a-f-]{36}$'
     and exists (
       select 1 from public.race_catalogue_entries c
       where c.id = substr(p_group_key, length('catalogue:') + 1)::uuid
         and c.event_id is null
     );
$$;

revoke all on function private.catalogue_entry_preparable(text) from public, anon, authenticated;

-- ============================================================
-- 02. La lecture du site
-- ============================================================

create or replace function public.admin_launch_race_discovery(
  p_group_key text,
  p_site_url text default null
)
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

  -- 0172 : une course demandée encore en attente, ou dont la fiche existe ;
  -- 0174 : ou une course du catalogue sans fiche, préparée à l'avance.
  if not exists (
    select 1 from public.race_requests r
    where r.status = 'pending'
      and private.race_request_group(r.catalogue_entry_id, r.requested_name) = p_group_key
  ) and not exists (
    select 1 from private.race_request_drafts d where d.group_key = p_group_key
  ) and not private.catalogue_entry_preparable(p_group_key) then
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
       order by r.created_at limit 1),
      -- 0172 : le site saisi sur la fiche de l'événement.
      (select e.official_website_url from private.race_request_drafts d
       join public.events e on e.id = d.event_id
       where d.group_key = p_group_key and e.official_website_url ~* '^https?://')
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


-- ============================================================
-- 03. La fiche à valider
-- ============================================================

create or replace function public.admin_create_event_for_race_request(p_group_key text, p_payload jsonb)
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

  -- 0174 : une course du catalogue sans fiche se prépare sans demande.
  if not exists (
    select 1 from public.race_requests r
    where r.status = 'pending'
      and private.race_request_group(r.catalogue_entry_id, r.requested_name) = p_group_key
  ) and not private.catalogue_entry_preparable(p_group_key) then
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
-- 04. La liste du catalogue suit la préparation
-- ============================================================

drop function public.admin_list_race_catalogue(text, integer);

create function public.admin_list_race_catalogue(
  p_query text default null,
  p_limit integer default 200,
  p_entry_id uuid default null
)
returns table (
  id uuid,
  name text,
  city text,
  country_code char(2),
  usual_month smallint,
  website_url text,
  event_id uuid,
  event_name text,
  import_label text,
  created_at timestamptz,
  requests bigint,
  draft_event_id uuid,
  discovery_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_pluka_admin('admin_list_race_catalogue');

  return query
  select c.id, c.name, c.city, c.country_code, c.usual_month, c.website_url,
         c.event_id, e.name, c.import_label, c.created_at,
         (select count(*) from public.race_requests r where r.catalogue_entry_id = c.id),
         (select d.event_id from private.race_request_drafts d
          where d.group_key = 'catalogue:' || c.id::text),
         (select x.status from private.race_request_discoveries x
          where x.group_key = 'catalogue:' || c.id::text and x.status <> 'superseded'
          order by x.created_at desc limit 1)
  from public.race_catalogue_entries c
  left join public.events e on e.id = c.event_id
  where (p_entry_id is null or c.id = p_entry_id)
    and (nullif(btrim(coalesce(p_query, '')), '') is null
         or c.search_key like '%' || public.race_search_key(p_query) || '%')
  order by c.name
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end;
$$;

revoke all on function public.admin_list_race_catalogue(text, integer, uuid) from public, anon;
grant execute on function public.admin_list_race_catalogue(text, integer, uuid) to authenticated;

-- ============================================================
-- 05. Publiée, la fiche se relie à sa course du catalogue
-- ============================================================

-- Avant 0174, ce lien ne se posait qu'au rattachement des demandes : une fiche
-- préparée sans demande serait restée invisible dans la recherche du coureur.
-- Une entrée déjà reliée à un autre événement n'est pas touchée.
create function private.link_catalogue_entry_on_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.race_catalogue_entries c
  set event_id = new.id
  from private.race_request_drafts d
  where d.event_id = new.id
    and d.group_key = 'catalogue:' || c.id::text
    and c.event_id is null;
  return null;
end;
$$;

revoke all on function private.link_catalogue_entry_on_publish() from public, anon, authenticated;

create trigger link_catalogue_entry_on_publish
after update of status on public.events
for each row
when (new.status = 'published' and old.status is distinct from 'published')
execute function private.link_catalogue_entry_on_publish();

commit;
