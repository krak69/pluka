-- PLUKA — Brief organisateur et Accueil : les sujets participants
-- Référence : 00_PRODUCT_SPEC §27.1 (« principaux sujets participants »),
-- §27.2 (J-3 : « sujets participants critiques »), §34 ; RACE_INTELLIGENCE
-- §115, §117 ; migrations 0131, 0134 (Brief), 0139, 0140 (questions agrégées).
--
-- Le Brief reprend les agrégats de « Ce que vos participants cherchent » :
-- par épreuve, les trois thèmes les plus demandés sur 7 jours et les thèmes
-- restés sans information publiée. Mêmes lignes, mêmes seuils (≥ 10
-- participants), aucun texte de question : le Brief se partage par lien.
-- Rien n'est mêlé aux chiffres de Race Intelligence (§115).

begin;

-- ------------------------------------------------------------
-- 1. Les sujets participants d'une épreuve
-- ------------------------------------------------------------

create or replace function private.organizer_brief_questions(p_race_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (
    select 1 from public.question_insight_snapshots s
    where s.race_id = p_race_id and s.kind in ('theme', 'missing') and s.participant_count >= 10
  ) then jsonb_build_object(
    'themes', coalesce((
      select jsonb_agg(jsonb_build_object('theme', t.theme, 'participantCount', t.participant_count)
        order by t.participant_count desc, t.theme)
      from (
        select s.theme, s.participant_count
        from public.question_insight_snapshots s
        where s.race_id = p_race_id and s.kind = 'theme' and s.participant_count >= 10
        order by s.participant_count desc, s.theme
        limit 3
      ) t), '[]'::jsonb),
    -- Une information publiée depuis le début de la fenêtre répond au manque.
    'missing', coalesce((
      select jsonb_agg(jsonb_build_object('theme', s.theme, 'participantCount', s.participant_count)
        order by s.participant_count desc, s.theme)
      from public.question_insight_snapshots s
      where s.race_id = p_race_id and s.kind = 'missing' and s.participant_count >= 10
        and not exists (
          select 1
          from public.race_facts f
          join public.race_fact_versions v on v.id = f.current_version_id
          where f.race_id = p_race_id and f.archived_at is null
            and f.category::text = s.theme
            and v.workflow_status = 'published'
            and v.published_at >= s.window_start)), '[]'::jsonb)
  ) end;
$$;

revoke all on function private.organizer_brief_questions(uuid) from public, anon, authenticated;

comment on function private.organizer_brief_questions(uuid) is
  'Brief (0141) : les sujets participants d''une épreuve, depuis question_insight_snapshots — trois thèmes au plus, et les thèmes sans information publiée ; chaque ligne ≥ 10 participants ; aucun texte de question.';

-- ------------------------------------------------------------
-- 2. Le contenu du Brief : 0134, plus les sujets participants
-- ------------------------------------------------------------

create or replace function private.organizer_brief_content(p_edition_id uuid)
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
        ),
        -- RI16 (0134) : nul hors pilote ou sans analyse.
        'intelligence', private.organizer_brief_intelligence(r.id),
        -- 0141 : les sujets participants, nuls sans agrégat d'au moins 10.
        'questions', private.organizer_brief_questions(r.id)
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
  'Le contenu du Brief organisateur (0131, 0134, 0141) : des comptes, des informations officielles, les conclusions Race Intelligence masquées et les sujets participants agrégés ; jamais une ligne de participant.';

-- ------------------------------------------------------------
-- 3. Écrire le Brief : les questions agrégées d'abord à jour
-- ------------------------------------------------------------

create or replace function private.write_organizer_brief(p_edition_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_race uuid;
  v_content jsonb;
begin
  -- Même règle qu'à l'ouverture de l'onglet Participants : recalcul au-delà de 15 minutes.
  for v_race in
    select r.id from public.races r
    where r.edition_id = p_edition_id and r.status not in ('cancelled', 'archived')
      and coalesce((select max(s.generated_at) from public.question_insight_snapshots s
                    where s.race_id = r.id), '-infinity') < now() - interval '15 minutes'
  loop
    perform private.refresh_question_insights(v_race);
  end loop;

  v_content := private.organizer_brief_content(p_edition_id);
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

commit;
