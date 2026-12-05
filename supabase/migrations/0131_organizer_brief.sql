/*
 * 0131 — Brief organisateur.
 *
 * 00_PRODUCT_SPEC §27 ; 01_ARCHITECTURE §21.2 ; 02_DATA_MODEL §24.3 ;
 * 03_PRIVACY_RLS §75 à §78, §123 ; 05_ROUTES_FLOWS §6.4, §12.3 ;
 * ACCEPTANCE §36 ; décisions du 2026-12-05.
 *
 * - Un Brief par édition : une ligne de `organizer_briefs` (race_id nul),
 *   réécrite à chaque génération. Son contenu est un JSON déjà agrégé, construit
 *   ici seulement (`private.organizer_brief_content`) : aucune ligne de
 *   participant, aucun Plan, aucun e-mail, aucun identifiant de coureur.
 * - Généré chaque nuit pour les éditions à venir (pg_cron), et à l'ouverture
 *   par un membre de l'organisation quand il a plus d'une heure. Le calcul est
 *   court et sans appel extérieur : il n'a pas besoin de passer par une file.
 * - Le moteur Race Intelligence n'existe pas : peloton, flux, barrières et
 *   Conditions agrégées n'apparaissent pas. Rien n'est annoncé ni inventé.
 * - Partage hors compte : owner ou admin créent ou révoquent le lien ; un
 *   seul lien actif par édition ; il expire à la fin du lendemain de la
 *   dernière course. Jeton haché (SHA-256), jamais stocké en clair. La page
 *   partagée compte ses ouvertures, au jour, sans adresse ni identité.
 */

begin;

-- ============================================================
-- 1. Une ligne par édition
-- ============================================================

-- Une génération plus récente qu'un lien encore valide ne doit pas le rendre
-- invalide : l'expiration se compare à l'heure, pas à la génération.
alter table public.organizer_briefs
  drop constraint organizer_briefs_check,
  add column share_created_at timestamptz,
  add column share_created_by_user_id uuid references public.users(id) on delete set null,
  add column share_open_count integer not null default 0 check (share_open_count >= 0),
  add column share_last_opened_on date,
  add constraint organizer_briefs_share_complete check (
    share_token_hash is null or (share_expires_at is not null and share_created_at is not null)
  );

create unique index ux_organizer_briefs_edition
  on public.organizer_briefs (edition_id)
  where race_id is null;

comment on table public.organizer_briefs is
  'Brief organisateur (0131) : un snapshot agrégé par édition, réécrit à chaque génération. Jamais de donnée individuelle.';
comment on column public.organizer_briefs.share_open_count is
  'Ouvertures du lien partagé (0131). Sans adresse ni identité.';

-- ============================================================
-- 2. Le contenu : agrégé, construit ici seulement
-- ============================================================

create function private.organizer_brief_content(p_edition_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with races as (
    select r.id, r.name, r.start_datetime, r.timezone, r.cutoff_datetime
    from public.races r
    where r.edition_id = p_edition_id and r.status not in ('cancelled', 'archived')
  ),
  -- Une information compte quand sa version courante est publiée.
  published as (
    select f.race_id, f.category
    from public.race_facts f
    join public.race_fact_versions v on v.id = f.current_version_id
    where f.race_id in (select id from races)
      and f.archived_at is null
      and v.workflow_status = 'published'
  ),
  per_race as (
    select
      r.id,
      r.name,
      r.start_datetime,
      jsonb_build_object(
        'name', r.name,
        'startAt', r.start_datetime,
        'info', jsonb_build_object(
          'cutoffs',
            r.cutoff_datetime is not null
            or exists (select 1 from public.race_waypoints w where w.race_id = r.id and w.waypoint_type = 'cutoff')
            or exists (select 1 from published p where p.race_id = r.id and p.category = 'cutoff'),
          'aidStations',
            exists (
              select 1 from public.race_waypoints w
              where w.race_id = r.id and w.waypoint_type in ('aid_station', 'water')
            )
            or exists (select 1 from published p where p.race_id = r.id and p.category = 'aid'),
          'equipment',
            exists (select 1 from published p where p.race_id = r.id and p.category = 'equipment')
        ),
        'conflicts', (
          select count(*) from private.fact_candidates c
          where c.race_id = r.id and c.status = 'conflict'
        ),
        'toCheck', (
          select count(*) from private.fact_candidates c
          where c.race_id = r.id and c.status in ('detected', 'needs_review')
        ),
        'registered', (
          select count(*) from public.participant_races pr
          where pr.race_id = r.id and pr.status <> 'archived'
        ),
        'activated', (
          select count(*) from public.participant_races pr
          where pr.race_id = r.id and pr.status <> 'archived' and pr.user_id is not null
        ),
        'waves', (select count(*) from public.race_start_waves w where w.race_id = r.id),
        'activeNotices', (
          select count(*) from public.race_notices n
          where n.race_id = r.id
            and n.archived_at is null
            and (n.effective_until is null or n.effective_until > now())
        )
      ) as body
    from races r
  ),
  -- Les changements officiels des 14 derniers jours : catégorie d'une
  -- information, titre d'un avis publié — de l'information officielle.
  changes as (
    select * from (
      select
        v.published_at as at,
        jsonb_build_object(
          'kind', 'fact', 'raceName', r.name, 'category', f.category, 'at', v.published_at
        ) as body
      from public.race_fact_versions v
      join public.race_facts f on f.id = v.fact_id
      join races r on r.id = f.race_id
      where v.workflow_status = 'published'
        and v.published_at > now() - interval '14 days'
        -- Une première publication n'est pas un changement.
        and v.version_number > 1
      union all
      select
        n.published_at,
        jsonb_build_object(
          'kind', 'notice', 'raceName', r.name, 'noticeType', n.notice_type,
          'severity', n.severity, 'title', n.title, 'at', n.published_at
        )
      from public.race_notices n
      join races r on r.id = n.race_id
      where n.archived_at is null and n.published_at > now() - interval '14 days'
    ) all_changes
    order by at desc
    limit 10
  ),
  community as (
    select
      count(*) as topics,
      count(*) filter (where t.created_at > now() - interval '7 days') as this_week
    from public.community_threads t
    where t.edition_id = p_edition_id and t.status = 'published'
  ),
  top_category as (
    select t.category
    from public.community_threads t
    where t.edition_id = p_edition_id and t.status = 'published'
    group by t.category
    order by count(*) desc, t.category
    limit 1
  )
  select jsonb_build_object(
    'version', 1,
    'eventName', ev.name,
    'editionYear', e.year,
    'timezone', coalesce((select r.timezone from races r order by r.start_datetime limit 1), 'Europe/Paris'),
    'firstStartAt', (select min(r.start_datetime) from races r),
    'lastStartAt', (select max(r.start_datetime) from races r),
    'races', coalesce((select jsonb_agg(p.body order by p.start_datetime, p.name) from per_race p), '[]'::jsonb),
    'changes', coalesce((select jsonb_agg(c.body order by c.at desc) from changes c), '[]'::jsonb),
    'community', (
      select jsonb_build_object(
        'topics', c.topics,
        'topicsThisWeek', c.this_week,
        'topCategory', (select tc.category from top_category tc)
      )
      from community c
    )
  )
  from public.editions e
  join public.events ev on ev.id = e.event_id
  where e.id = p_edition_id;
$$;

revoke all on function private.organizer_brief_content(uuid) from public, anon, authenticated;

comment on function private.organizer_brief_content(uuid) is
  'Le contenu du Brief organisateur (0131) : des comptes et des informations officielles, jamais une ligne de participant.';

/* Écrit le snapshot de l'édition ; garde le lien de partage. */
create function private.write_organizer_brief(p_edition_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_content jsonb := private.organizer_brief_content(p_edition_id);
begin
  if v_content is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.organizer_briefs as b (edition_id, race_id, content, generated_at)
  values (p_edition_id, null, v_content, now())
  on conflict (edition_id) where race_id is null
  do update set content = excluded.content, generated_at = excluded.generated_at;
end;
$$;

revoke all on function private.write_organizer_brief(uuid) from public, anon, authenticated;

/* Ce que l'organisation lit : le Brief et l'état de son lien, jamais le hash. */
create function private.organizer_brief_view(p_edition_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'generatedAt', b.generated_at,
    'content', b.content,
    'share', case
      when b.share_token_hash is null or b.revoked_at is not null then null
      else jsonb_build_object(
        'createdAt', b.share_created_at,
        'expiresAt', b.share_expires_at,
        'expired', b.share_expires_at <= now(),
        'openCount', b.share_open_count,
        'lastOpenedOn', b.share_last_opened_on
      )
    end
  )
  from public.organizer_briefs b
  where b.edition_id = p_edition_id and b.race_id is null;
$$;

revoke all on function private.organizer_brief_view(uuid) from public, anon, authenticated;

-- ============================================================
-- 3. Lire le Brief, depuis l'organisation
-- ============================================================

/*
 * Tout membre de l'organisation de l'édition (ou un admin PLUKA) lit le
 * Brief. Plus vieux qu'une heure, ou absent, il est régénéré d'abord.
 */
create function public.organizer_brief(p_edition_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_generated timestamptz;
begin
  if auth.uid() is null then
    raise exception 'session requise' using errcode = '42501';
  end if;
  if not (private.user_can_manage_edition(p_edition_id, 'viewer') or private.is_pluka_admin()) then
    raise exception 'lecture réservée à l''organisation' using errcode = '42501';
  end if;

  select b.generated_at into v_generated
  from public.organizer_briefs b
  where b.edition_id = p_edition_id and b.race_id is null;

  if v_generated is null or v_generated < now() - interval '1 hour' then
    perform private.write_organizer_brief(p_edition_id);
  end if;

  return private.organizer_brief_view(p_edition_id);
end;
$$;

comment on function public.organizer_brief(uuid) is
  'Le Brief organisateur d''une édition (0131), régénéré s''il a plus d''une heure. Membres de l''organisation.';

revoke all on function public.organizer_brief(uuid) from public, anon;
grant execute on function public.organizer_brief(uuid) to authenticated;

-- ============================================================
-- 4. Le lien de partage
-- ============================================================

/*
 * Owner ou admin. Remplace le lien précédent : un seul lien actif par
 * édition. Expire à la fin du lendemain de la dernière course, dans son
 * fuseau. Après cette date, aucun lien ne se crée (22023, RACE_OVER).
 */
create function public.create_organizer_brief_share(p_edition_id uuid, p_token_hash text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expires timestamptz;
begin
  if auth.uid() is null then
    raise exception 'session requise' using errcode = '42501';
  end if;
  if not private.user_can_manage_edition(p_edition_id, 'admin') then
    raise exception 'partage réservé au propriétaire et aux administrateurs' using errcode = '42501';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_TOKEN' using errcode = '22023';
  end if;

  select ((max(r.start_datetime at time zone r.timezone))::date + 2)::timestamp
           at time zone (array_agg(r.timezone order by r.start_datetime desc))[1]
  into v_expires
  from public.races r
  where r.edition_id = p_edition_id and r.status not in ('cancelled', 'archived');

  if v_expires is null then
    raise exception 'NO_RACE' using errcode = 'P0002';
  end if;
  if v_expires <= now() then
    raise exception 'RACE_OVER' using errcode = '22023';
  end if;

  perform private.write_organizer_brief(p_edition_id);

  update public.organizer_briefs b
  set share_token_hash = p_token_hash,
      share_expires_at = v_expires,
      share_created_at = now(),
      share_created_by_user_id = auth.uid(),
      share_open_count = 0,
      share_last_opened_on = null,
      revoked_at = null
  where b.edition_id = p_edition_id and b.race_id is null;

  perform private.record_audit(
    'organizer_brief.share',
    'organizer_briefs',
    (select b.id from public.organizer_briefs b where b.edition_id = p_edition_id and b.race_id is null),
    jsonb_build_object('editionId', p_edition_id, 'expiresAt', v_expires)
  );

  return v_expires;
end;
$$;

comment on function public.create_organizer_brief_share(uuid, text) is
  'Crée le lien de partage du Brief (0131), en remplaçant le précédent. Owner / admin. Journalisé.';

revoke all on function public.create_organizer_brief_share(uuid, text) from public, anon;
grant execute on function public.create_organizer_brief_share(uuid, text) to authenticated;

create function public.revoke_organizer_brief_share(p_edition_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'session requise' using errcode = '42501';
  end if;
  if not private.user_can_manage_edition(p_edition_id, 'admin') then
    raise exception 'partage réservé au propriétaire et aux administrateurs' using errcode = '42501';
  end if;

  update public.organizer_briefs b
  set share_token_hash = null, revoked_at = now()
  where b.edition_id = p_edition_id and b.race_id is null and b.share_token_hash is not null
  returning b.id into v_id;

  if v_id is not null then
    perform private.record_audit(
      'organizer_brief.revoke', 'organizer_briefs', v_id, jsonb_build_object('editionId', p_edition_id)
    );
  end if;
end;
$$;

comment on function public.revoke_organizer_brief_share(uuid) is
  'Coupe le lien de partage du Brief (0131). Owner / admin. Journalisé.';

revoke all on function public.revoke_organizer_brief_share(uuid) from public, anon;
grant execute on function public.revoke_organizer_brief_share(uuid) to authenticated;

/*
 * La page partagée : sans session. Rend `unknown` (aucun lien, ou révoqué),
 * `expired`, ou `valid` avec le snapshot et le nom de l'événement — rien
 * d'autre. Une ouverture valide est comptée, au jour.
 */
create function public.organizer_brief_by_token(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_brief public.organizer_briefs%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('state', 'unknown');
  end if;

  select * into v_brief
  from public.organizer_briefs b
  where b.share_token_hash = p_token_hash and b.revoked_at is null;

  if not found then
    return jsonb_build_object('state', 'unknown');
  end if;
  if v_brief.share_expires_at <= now() then
    return jsonb_build_object('state', 'expired');
  end if;

  update public.organizer_briefs b
  set share_open_count = b.share_open_count + 1,
      share_last_opened_on = current_date
  where b.id = v_brief.id;

  return jsonb_build_object(
    'state', 'valid',
    'generatedAt', v_brief.generated_at,
    'content', v_brief.content
  );
end;
$$;

comment on function public.organizer_brief_by_token(text) is
  'Le Brief partagé (0131), par le hash de son jeton. Sans session ; snapshot agrégé seulement.';

revoke all on function public.organizer_brief_by_token(text) from public;
grant execute on function public.organizer_brief_by_token(text) to anon, authenticated;

-- ============================================================
-- 5. Chaque nuit, les éditions à venir
-- ============================================================

/*
 * Les éditions dont une course part dans les 120 jours, ou est partie hier :
 * le Brief suit l'échéance (§27.2) et le lien partagé reste frais sans que
 * personne n'ouvre l'organisation.
 */
create function private.refresh_upcoming_organizer_briefs()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_edition uuid;
  v_count integer := 0;
begin
  for v_edition in
    select distinct r.edition_id
    from public.races r
    join public.editions e on e.id = r.edition_id
    join public.events ev on ev.id = e.event_id
    where r.status not in ('cancelled', 'archived')
      and ev.organization_id is not null
      and r.start_datetime between now() - interval '1 day' and now() + interval '120 days'
  loop
    perform private.write_organizer_brief(v_edition);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function private.refresh_upcoming_organizer_briefs() from public, anon, authenticated;

comment on function private.refresh_upcoming_organizer_briefs() is
  'Régénère le Brief des éditions à venir (0131). Lancée chaque nuit par pg_cron.';

-- Chaque nuit à 4 h 07 UTC, après la purge de 3 h 17.
select cron.schedule(
  'pluka-organizer-briefs',
  '7 4 * * *',
  $$ select private.refresh_upcoming_organizer_briefs() $$
);

commit;
