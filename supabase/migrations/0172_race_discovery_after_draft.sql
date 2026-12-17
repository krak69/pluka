-- 0172 — La lecture du site après la création de la fiche
-- (SOURCES_EXTRACTION §11.2, décision du 2026-12-17).
--
-- Une fiche créée sans proposition — avant 0169, ou quand la lecture n'avait
-- rien trouvé — gardait une seule épreuve, sans moyen de relire le site :
-- `admin_launch_race_discovery` exigeait une demande encore en attente, et
-- la file masque la lecture dès que la fiche existe.
--
-- 1. Le lancement accepte aussi une course dont la fiche existe (lien 0168),
--    avant comme après le rattachement des demandes. Le site officiel de
--    l'événement s'ajoute aux sites connus.
-- 2. `admin_get_event_race_discovery` rend, pour un événement lié à une
--    course demandée, la clé de la course et sa dernière lecture.
--
-- Rien ne change pour la proposition elle-même : la page de l'événement n'en
-- montre que les épreuves absentes, et l'ajout reste un geste humain.

begin;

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

  -- 0172 : une course demandée encore en attente, ou dont la fiche existe.
  if not exists (
    select 1 from public.race_requests r
    where r.status = 'pending'
      and private.race_request_group(r.catalogue_entry_id, r.requested_name) = p_group_key
  ) and not exists (
    select 1 from private.race_request_drafts d where d.group_key = p_group_key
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

-- La course demandée d'un événement, et sa dernière lecture du site. Null
-- quand l'événement n'est pas né d'une course demandée.
create function public.admin_get_event_race_discovery(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_group text;
  v_site text;
begin
  perform private.assert_pluka_admin('admin_get_event_race_discovery');

  select d.group_key into v_group
  from private.race_request_drafts d
  where d.event_id = p_event_id;

  if v_group is null then
    return null;
  end if;

  select coalesce(
    (select c.website_url from public.race_catalogue_entries c
     where v_group = 'catalogue:' || c.id::text),
    (select r.requested_website from public.race_requests r
     where r.requested_website is not null
       and private.race_request_group(r.catalogue_entry_id, r.requested_name) = v_group
     order by r.created_at limit 1),
    (select e.official_website_url from public.events e
     where e.id = p_event_id and e.official_website_url ~* '^https?://')
  ) into v_site;

  return jsonb_build_object(
    'groupKey', v_group,
    'knownSite', v_site,
    'discovery', public.admin_get_race_discovery(v_group)
  );
end;
$$;

revoke all on function public.admin_get_event_race_discovery(uuid) from public, anon;
grant execute on function public.admin_get_event_race_discovery(uuid) to authenticated;

-- 12 pages lues au plus (décision du 2026-12-17, au lieu de 6) : un événement
-- à une dizaine d'épreuves a une page par épreuve.
alter table private.race_request_discoveries
  drop constraint race_request_discoveries_pages,
  add constraint race_request_discoveries_pages check (pages_read between 0 and 12);

commit;
