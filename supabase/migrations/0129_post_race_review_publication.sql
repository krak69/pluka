-- PLUKA — Partager son bilan : un retour publié aux futurs participants
-- File target: supabase/migrations/0129_post_race_review_publication.sql
-- Référence : 00_PRODUCT_SPEC §21, §23 (décisions du 2026-12-05) · 03_PRIVACY_RLS
-- §54, §57, §93 · 02_DATA_MODEL §19.2
--
-- CE QUE CETTE MIGRATION FAIT
--
-- 1. Le coureur publie un retour tiré de son bilan : un sujet « Retours » dans
--    la communauté de son édition, et l'instantané de ce qu'il a choisi d'y
--    montrer (`post_race_review_publications`). Le bilan brut, la note privée,
--    la Nutrition, l'Assistance et le matériel ne sont jamais copiés (§57).
-- 2. Le prénom est facultatif. Sans lui, le retour se lit « Participant ·
--    <course> · édition <année> », sans photo, et ses propres réponses sous ce
--    sujet aussi. La modération sait toujours qui l'a écrit.
-- 3. Les éditions suivantes du même événement lisent un retour publié — le
--    retour seulement, pas les réponses de son édition — et peuvent le dire
--    utile ou le signaler. Elles n'y répondent pas : les réponses restent à
--    son édition.
-- 4. Un retour publié échappe à l'effacement de la Communauté à 12 mois
--    (0119) ; ses réponses et leurs signalements, non. Le coureur le retire
--    quand il veut ; supprimer son bilan le retire aussi.
-- 5. Plus d'écriture directe dans `post_race_review_publications` (0005).
-- 6. `export_my_data` rend les retours publiés.
--
-- CE QU'ELLE NE FAIT PAS
--
-- Pas de modification d'un retour publié : le retirer, puis le republier.

begin;

-- ============================================================
-- 1. L'instantané publié
-- ============================================================

alter table public.post_race_review_publications
  add column published_change_text text,
  add constraint post_race_review_publications_advice_length_check
    check (
      published_advice_text is null
      or char_length(btrim(published_advice_text)) between 1 and 2000
    ),
  add constraint post_race_review_publications_change_length_check
    check (published_change_text is null or char_length(published_change_text) <= 2000),
  add constraint post_race_review_publications_author_length_check
    check (published_author_name is null or char_length(published_author_name) <= 200),
  -- Le chrono n'est copié que si le coureur a choisi de le montrer.
  add constraint post_race_review_publications_time_shown_check
    check (show_finish_time or published_actual_duration_seconds is null);

comment on column public.post_race_review_publications.published_change_text is
  '« Ce que je changerais », copié du bilan seulement si le coureur a choisi de le publier (0129).';
comment on column public.post_race_review_publications.published_author_name is
  'Le nom affiché au moment de publier ; nul quand le coureur publie sans son prénom (0129).';

create index if not exists ix_post_race_review_publications_thread
  on public.post_race_review_publications(community_thread_id)
  where community_thread_id is not null;

-- Les écritures passent par les fonctions ci-dessous (AGENTS §27). La lecture
-- du propriétaire reste.
drop policy post_race_review_publications__insert__owner on public.post_race_review_publications;
drop policy post_race_review_publications__update__owner on public.post_race_review_publications;
drop policy post_race_review_publications__delete__owner on public.post_race_review_publications;
revoke insert, update, delete on public.post_race_review_publications from authenticated;

-- Un sujet supprimé (retiré par son auteur, ou son compte effacé) n'est plus
-- un retour publié.
create or replace function private.unpublish_review_of_deleted_thread()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.post_race_review_publications p
  set is_published = false, community_thread_id = null
  where p.community_thread_id = new.id;
  return new;
end;
$$;

revoke all on function private.unpublish_review_of_deleted_thread() from public;

create trigger community_threads_unpublish_review
  after update of status on public.community_threads
  for each row
  when (new.status = 'deleted' and old.status is distinct from 'deleted')
  execute function private.unpublish_review_of_deleted_thread();

-- Un bilan supprimé emporte sa publication (cascade) : le sujet suit.
create or replace function private.retire_thread_of_deleted_publication()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.community_thread_id is not null then
    update public.community_threads t
    set status = 'deleted', updated_at = now()
    where t.id = old.community_thread_id and t.status <> 'deleted';
  end if;
  return old;
end;
$$;

revoke all on function private.retire_thread_of_deleted_publication() from public;

create trigger post_race_review_publications_retire_thread
  after delete on public.post_race_review_publications
  for each row
  execute function private.retire_thread_of_deleted_publication();

-- ============================================================
-- 2. Qui lit un retour publié, et sous quel nom
-- ============================================================

-- Un sujet est un retour publié tant que sa publication l'est et qu'il est en ligne.
create or replace function private.is_published_review_thread(p_thread_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.post_race_review_publications p
    join public.community_threads t on t.id = p.community_thread_id
    where p.community_thread_id = p_thread_id
      and p.is_published
      and t.status = 'published'
  );
$$;

revoke all on function private.is_published_review_thread(uuid) from public;

-- Les éditions suivantes du même événement : leurs participants, et leur
-- modération, lisent le retour publié d'une édition passée.
create or replace function private.user_reads_review_from_later_edition(p_thread_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.community_threads t
    join public.editions e on e.id = t.edition_id
    join public.editions later on later.event_id = e.event_id and later.year > e.year
    where t.id = p_thread_id
      and private.is_published_review_thread(t.id)
      and private.user_can_read_community_edition(later.id)
  );
$$;

revoke all on function private.user_reads_review_from_later_edition(uuid) from public;

-- Sans prénom : « Participant · <course> · édition <année> ». Nul sinon, et
-- pour un sujet qui n'est pas un retour publié.
create or replace function private.review_anonymous_label(p_thread_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select 'Participant · ' || coalesce(r.name || ' · ', '') || 'édition ' || e.year::text
  from public.post_race_review_publications p
  join public.community_threads t on t.id = p.community_thread_id
  join public.editions e on e.id = t.edition_id
  left join public.races r on r.id = t.race_id
  where p.community_thread_id = p_thread_id
    and p.is_published
    and not p.show_first_name;
$$;

revoke all on function private.review_anonymous_label(uuid) from public;

-- Ce que le retour montre, tel que publié.
create or replace function private.review_snapshot(p_thread_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'resultStatus', p.published_result_status,
    'durationSeconds', p.published_actual_duration_seconds,
    'overallFeeling', p.published_overall_feeling,
    'planAccuracy', p.published_plan_accuracy,
    'changeText', p.published_change_text,
    'editionYear', e.year
  )
  from public.post_race_review_publications p
  join public.community_threads t on t.id = p.community_thread_id
  join public.editions e on e.id = t.edition_id
  where p.community_thread_id = p_thread_id
    and p.is_published;
$$;

revoke all on function private.review_snapshot(uuid) from public;

-- ============================================================
-- 3. Publier, retirer, relire sa publication
-- ============================================================

/*
 * Publier un retour tiré du bilan d'une de ses courses. Rend l'identifiant du
 * sujet. Le ressenti et la justesse du Plan viennent du bilan tels qu'ils y
 * sont — nuls si le coureur ne les a pas remplis.
 */
create or replace function public.publish_post_race_review(
  p_participant_race_id uuid,
  p_title text,
  p_advice text,
  p_show_first_name boolean,
  p_show_finish_time boolean,
  p_show_change boolean,
  p_waypoint_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_review public.post_race_reviews;
  v_race public.races;
  v_advice text := btrim(coalesce(p_advice, ''));
  v_thread uuid;
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  -- Le verrou sur le bilan sérialise deux envois du même retour.
  select rv.* into v_review
  from public.post_race_reviews rv
  join public.participant_races pr on pr.id = rv.participant_race_id
  where rv.participant_race_id = p_participant_race_id
    and pr.user_id = v_user
    and pr.status <> 'archived'
  for update of rv;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  select r.* into v_race
  from public.races r
  join public.participant_races pr on pr.race_id = r.id
  where pr.id = p_participant_race_id;

  if exists (
    select 1
    from public.post_race_review_publications p
    join public.community_threads t on t.id = p.community_thread_id
    where p.review_id = v_review.id and p.is_published and t.status <> 'deleted'
  ) then
    raise exception 'ALREADY_PUBLISHED' using errcode = '23505';
  end if;

  if char_length(v_advice) not between 1 and 2000 then
    raise exception 'INVALID_ADVICE' using errcode = '22023';
  end if;

  if p_waypoint_id is not null and not exists (
    select 1 from public.race_waypoints w
    where w.id = p_waypoint_id and w.race_id = v_race.id
  ) then
    raise exception 'INVALID_WAYPOINT' using errcode = '22023';
  end if;

  insert into public.community_threads
    (edition_id, race_id, author_user_id, category, title, body, linked_waypoint_id)
  values (
    v_race.edition_id, v_race.id, v_user, 'review',
    btrim(coalesce(p_title, '')), v_advice, p_waypoint_id
  )
  returning id into v_thread;

  insert into public.post_race_review_publications as pub (
    review_id, is_published, show_first_name, show_finish_time, published_advice_text,
    linked_waypoint_id, community_thread_id, published_at, published_author_name,
    published_result_status, published_actual_duration_seconds, published_overall_feeling,
    published_plan_accuracy, published_change_text
  )
  values (
    v_review.id, true, coalesce(p_show_first_name, false), coalesce(p_show_finish_time, false),
    v_advice, p_waypoint_id, v_thread, now(),
    case when p_show_first_name then private.community_author_label(v_user) end,
    v_review.result_status,
    case when p_show_finish_time then v_review.actual_duration_seconds end,
    v_review.overall_feeling,
    v_review.plan_accuracy,
    case when p_show_change then nullif(btrim(v_review.change_text), '') end
  )
  on conflict (review_id) do update set
    is_published = true,
    show_first_name = excluded.show_first_name,
    show_finish_time = excluded.show_finish_time,
    published_advice_text = excluded.published_advice_text,
    linked_waypoint_id = excluded.linked_waypoint_id,
    community_thread_id = excluded.community_thread_id,
    published_at = excluded.published_at,
    published_author_name = excluded.published_author_name,
    published_result_status = excluded.published_result_status,
    published_actual_duration_seconds = excluded.published_actual_duration_seconds,
    published_overall_feeling = excluded.published_overall_feeling,
    published_plan_accuracy = excluded.published_plan_accuracy,
    published_change_text = excluded.published_change_text;

  return v_thread;
end;
$$;

-- Retirer son retour : son sujet est supprimé, la publication suit (déclencheur).
-- Sans retour publié, rien ne se passe.
create or replace function public.withdraw_post_race_review(p_participant_race_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  update public.community_threads t
  set status = 'deleted', updated_at = now()
  from public.post_race_review_publications p
  join public.post_race_reviews rv on rv.id = p.review_id
  join public.participant_races pr on pr.id = rv.participant_race_id
  where t.id = p.community_thread_id
    and rv.participant_race_id = p_participant_race_id
    and pr.user_id = v_user
    and t.status <> 'deleted';
end;
$$;

-- Sa publication pour une de ses courses : nulle sans retour en ligne. Un
-- retour masqué par la modération est rendu, avec son état.
create or replace function public.my_post_race_publication(p_participant_race_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'threadId', t.id,
    'status', t.status,
    'title', t.title,
    'publishedAt', p.published_at,
    'showFirstName', p.show_first_name,
    'showFinishTime', p.show_finish_time,
    'showChange', p.published_change_text is not null
  )
  from public.post_race_review_publications p
  join public.post_race_reviews rv on rv.id = p.review_id
  join public.participant_races pr on pr.id = rv.participant_race_id
  join public.community_threads t on t.id = p.community_thread_id
  where rv.participant_race_id = p_participant_race_id
    and pr.user_id = (select auth.uid())
    and p.is_published
    and t.status <> 'deleted';
$$;

revoke all on function public.publish_post_race_review(uuid, text, text, boolean, boolean, boolean, uuid)
  from public, anon;
revoke all on function public.withdraw_post_race_review(uuid) from public, anon;
revoke all on function public.my_post_race_publication(uuid) from public, anon;
grant execute on function public.publish_post_race_review(uuid, text, text, boolean, boolean, boolean, uuid)
  to authenticated;
grant execute on function public.withdraw_post_race_review(uuid) to authenticated;
grant execute on function public.my_post_race_publication(uuid) to authenticated;

-- ============================================================
-- 4. La liste d'une communauté : ses sujets, et les retours des éditions passées
-- ============================================================

-- La forme de retour change : la fonction se recrée.
drop function public.community_threads_list(uuid);

create function public.community_threads_list(p_edition_id uuid)
returns table (
  id uuid,
  race_id uuid,
  race_name text,
  category public.community_category,
  title text,
  waypoint_id uuid,
  waypoint_name text,
  author_label text,
  author_avatar jsonb,
  is_mine boolean,
  status public.community_content_status,
  created_at timestamptz,
  last_activity_at timestamptz,
  reply_count integer,
  useful_count integer,
  useful_by_me boolean,
  -- L'année d'une édition passée ; nulle pour un sujet de cette édition.
  edition_year smallint,
  -- L'instantané d'un retour publié ; nul pour un autre sujet.
  review jsonb
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := (select auth.uid());
  v_event uuid;
  v_year smallint;
begin
  if v_user is null or not private.user_can_read_community_edition(p_edition_id) then
    raise exception 'communauté inaccessible' using errcode = '42501';
  end if;

  select e.event_id, e.year into v_event, v_year from public.editions e where e.id = p_edition_id;

  return query
  select
    t.id,
    t.race_id,
    r.name,
    t.category,
    t.title,
    t.linked_waypoint_id,
    w.name,
    coalesce(private.review_anonymous_label(t.id), private.community_author_label(t.author_user_id)),
    case
      when private.review_anonymous_label(t.id) is not null then jsonb_build_object('kind', 'neutral')
      else private.community_author_avatar(t.author_user_id)
    end,
    coalesce(t.author_user_id = v_user, false),
    t.status,
    t.created_at,
    case
      when t.edition_id = p_edition_id then greatest(t.created_at, coalesce(posts.last_at, t.created_at))
      else t.created_at
    end,
    -- Les réponses d'une édition passée restent à son édition.
    case when t.edition_id = p_edition_id then coalesce(posts.n, 0) else 0 end,
    coalesce(useful.n, 0),
    coalesce(useful.mine, false),
    case when t.edition_id <> p_edition_id then te.year end,
    private.review_snapshot(t.id)
  from public.community_threads t
  join public.editions te on te.id = t.edition_id
  left join public.races r on r.id = t.race_id
  left join public.race_waypoints w on w.id = t.linked_waypoint_id
  left join lateral (
    select count(*)::integer as n, max(p.created_at) as last_at
    from public.community_posts p
    where p.thread_id = t.id and p.status = 'published'
  ) posts on true
  left join lateral (
    select count(*)::integer as n, bool_or(c.user_id = v_user) as mine
    from public.community_reactions c
    where c.thread_id = t.id and c.reaction_type = 'useful'
  ) useful on true
  where (
      t.edition_id = p_edition_id
      and (t.status = 'published' or (t.status = 'hidden' and t.author_user_id = v_user))
    )
    or (
      te.event_id = v_event
      and te.year < v_year
      and private.is_published_review_thread(t.id)
    )
  order by 13 desc, t.id
  limit 300;
end;
$$;

revoke all on function public.community_threads_list(uuid) from public, anon;
grant execute on function public.community_threads_list(uuid) to authenticated;

-- ============================================================
-- 5. Le sujet
-- ============================================================

-- Même lecture qu'en 0117, plus : le retour publié et son instantané ; la
-- lecture par une édition suivante (le retour seul, sans réponses, sans
-- pouvoir répondre) ; l'auteur sans prénom quand il l'a choisi.
create or replace function public.community_thread_read(p_thread_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_thread public.community_threads;
  v_later boolean := false;
  v_moderator boolean;
  v_anonymous text;
  v_posts jsonb;
  v_useful integer;
  v_useful_mine boolean;
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  select * into v_thread from public.community_threads t where t.id = p_thread_id;
  if not found then
    raise exception 'sujet inaccessible' using errcode = '42501';
  end if;
  if not private.user_can_read_community_edition(v_thread.edition_id) then
    v_later := private.user_reads_review_from_later_edition(v_thread.id);
    if not v_later then
      raise exception 'sujet inaccessible' using errcode = '42501';
    end if;
  end if;

  v_moderator := private.user_can_moderate_community_edition(v_thread.edition_id);
  if v_thread.status = 'deleted'
    or (v_thread.status = 'hidden' and v_thread.author_user_id is distinct from v_user and not v_moderator)
  then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  v_anonymous := private.review_anonymous_label(v_thread.id);

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'authorLabel', case
        when v_anonymous is not null and p.author_user_id = v_thread.author_user_id then v_anonymous
        else private.community_author_label(p.author_user_id)
      end,
      'authorAvatar', case
        when v_anonymous is not null and p.author_user_id = v_thread.author_user_id
          then jsonb_build_object('kind', 'neutral')
        else private.community_author_avatar(p.author_user_id)
      end,
      'isMine', coalesce(p.author_user_id = v_user, false),
      'status', p.status,
      'body', p.body,
      'createdAt', p.created_at,
      'usefulCount', (
        select count(*) from public.community_reactions c
        where c.post_id = p.id and c.reaction_type = 'useful'
      ),
      'usefulByMe', exists (
        select 1 from public.community_reactions c
        where c.post_id = p.id and c.reaction_type = 'useful' and c.user_id = v_user
      ),
      'openReportCount', case when v_moderator then (
        select count(*) from public.community_reports r
        where r.post_id = p.id and r.status in ('open', 'reviewed')
      ) else 0 end,
      'hiddenReason', case when p.status = 'hidden' then p.hidden_reason end,
      'hiddenNote', case when p.status = 'hidden' then p.hidden_note end
    ) order by p.created_at, p.id), '[]'::jsonb)
  into v_posts
  from public.community_posts p
  where p.thread_id = p_thread_id
    and not v_later
    and (
      p.status = 'published'
      or (p.status = 'hidden' and (p.author_user_id = v_user or v_moderator))
    );

  select count(*)::integer, coalesce(bool_or(c.user_id = v_user), false)
  into v_useful, v_useful_mine
  from public.community_reactions c
  where c.thread_id = p_thread_id and c.reaction_type = 'useful';

  return jsonb_build_object(
    'id', v_thread.id,
    'editionId', v_thread.edition_id,
    'raceId', v_thread.race_id,
    'raceName', (select r.name from public.races r where r.id = v_thread.race_id),
    'category', v_thread.category,
    'title', v_thread.title,
    'body', v_thread.body,
    'waypointId', v_thread.linked_waypoint_id,
    'waypointName', (select w.name from public.race_waypoints w where w.id = v_thread.linked_waypoint_id),
    'authorLabel', coalesce(v_anonymous, private.community_author_label(v_thread.author_user_id)),
    'authorAvatar', case
      when v_anonymous is not null then jsonb_build_object('kind', 'neutral')
      else private.community_author_avatar(v_thread.author_user_id)
    end,
    'isMine', coalesce(v_thread.author_user_id = v_user, false),
    'status', v_thread.status,
    'createdAt', v_thread.created_at,
    'usefulCount', v_useful,
    'usefulByMe', v_useful_mine,
    'canReply', not v_later
      and v_thread.status = 'published'
      and private.user_participates_in_edition(v_thread.edition_id),
    'canModerate', v_moderator,
    'openReportCount', case when v_moderator then (
      select count(*) from public.community_reports r
      where r.thread_id = v_thread.id and r.status in ('open', 'reviewed')
    ) else 0 end,
    'hiddenReason', case when v_thread.status = 'hidden' then v_thread.hidden_reason end,
    'hiddenNote', case when v_thread.status = 'hidden' then v_thread.hidden_note end,
    'fromEarlierEdition', v_later,
    'review', private.review_snapshot(v_thread.id),
    'posts', v_posts
  );
end;
$$;

-- ============================================================
-- 6. « Utile » et signalement d'un retour lu par une édition suivante
-- ============================================================

-- Même garde qu'en 0114, plus : le retour publié lui-même (pas ses réponses),
-- pour qui le lit depuis une édition suivante.
create or replace function private.community_target_edition(p_thread_id uuid, p_post_id uuid)
returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_edition uuid;
begin
  if (p_thread_id is null) = (p_post_id is null) then
    raise exception 'INVALID_TARGET' using errcode = '22023';
  end if;

  if p_thread_id is not null then
    select t.edition_id into v_edition
    from public.community_threads t
    where t.id = p_thread_id and t.status = 'published';
  else
    select t.edition_id into v_edition
    from public.community_posts p
    join public.community_threads t on t.id = p.thread_id
    where p.id = p_post_id and p.status = 'published' and t.status = 'published';
  end if;

  if v_edition is null or not (
    private.user_participates_in_edition(v_edition)
    or (p_thread_id is not null and private.user_reads_review_from_later_edition(p_thread_id))
  ) then
    raise exception 'contenu inaccessible' using errcode = '42501';
  end if;

  return v_edition;
end;
$$;

revoke all on function private.community_target_edition(uuid, uuid) from public;

-- ============================================================
-- 7. L'effacement de la nuit : un retour publié reste
-- ============================================================

-- Même purge qu'en 0119, sauf pour la Communauté : un retour publié n'est pas
-- effacé 12 mois après son édition, ses réponses et leurs signalements oui.
create or replace function private.purge_expired_data(p_now timestamptz default now())
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_cutoff date := (p_now - interval '12 months')::date;
  v_rows integer;
  v_demographics integer;
  v_signals integer;
  v_audit integer;
  v_community_reports integer;
  v_community_threads integer;
  v_review_replies integer;
  v_editions uuid[];
  v_request record;
  v_inactive record;
  v_deleted integer := 0;
  v_cancelled integer := 0;
  v_blocked integer := 0;
  v_awaiting integer := 0;
  v_notices integer := 0;
begin
  -- Comptes d'abord : une participation détachée rejoint la liste de
  -- l'organisation, et suit la purge des listes juste après.
  for v_request in
    select r.user_id, r.requested_at, r.reason, r.notice_status, au.last_sign_in_at
    from private.account_deletion_requests r
    left join auth.users au on au.id = r.user_id
    where r.purge_after <= p_now
  loop
    if v_request.last_sign_in_at is not null
       and v_request.last_sign_in_at > v_request.requested_at then
      -- Revenu entre-temps : la demande tombe.
      delete from private.account_deletion_requests where user_id = v_request.user_id;
      v_cancelled := v_cancelled + 1;
    elsif v_request.reason = 'inactivity' and v_request.notice_status <> 'sent' then
      -- Jamais prévenu : on n'efface pas.
      v_awaiting := v_awaiting + 1;
    elsif private.account_deletion_blocker(v_request.user_id) is not null then
      -- Devenu non supprimable (une organisation, une publication) : on garde
      -- la demande, le support tranche.
      v_blocked := v_blocked + 1;
    else
      perform private.delete_user_account(v_request.user_id);
      v_deleted := v_deleted + 1;
    end if;
  end loop;

  -- Bientôt 3 ans sans connexion : prévenir, 30 jours avant.
  for v_inactive in
    select u.id
    from public.users u
    join auth.users au on au.id = u.id
    where coalesce(au.last_sign_in_at, au.created_at)
            < p_now - interval '3 years' + interval '30 days'
      and not exists (
        select 1 from private.account_deletion_requests r where r.user_id = u.id
      )
      and private.account_deletion_blocker(u.id) is null
  loop
    insert into private.account_deletion_requests
      (user_id, requested_at, purge_after, reason, notice_status)
    values (v_inactive.id, p_now, p_now + interval '30 days', 'inactivity', 'pending');

    insert into private.outbox_events
      (event_type, aggregate_type, aggregate_id, payload, idempotency_key)
    values (
      'email.account_inactivity',
      'user',
      v_inactive.id,
      jsonb_build_object('accountNoticeUserId', v_inactive.id),
      'email.account_inactivity:' || v_inactive.id::text || ':' || p_now::date::text
    )
    on conflict (idempotency_key) do nothing;

    v_notices := v_notices + 1;
  end loop;

  v_editions := array(
    select ed.id from public.editions ed
    where coalesce(ed.end_date, ed.start_date) < v_cutoff
  );

  delete from private.participant_demographics d
  using public.participant_races pr, public.races r
  where d.participant_race_id = pr.id
    and r.id = pr.race_id
    and r.edition_id = any(v_editions);
  get diagnostics v_demographics = row_count;

  delete from private.participant_performance_signals s
  using public.participant_races pr, public.races r
  where s.participant_race_id = pr.id
    and r.id = pr.race_id
    and r.edition_id = any(v_editions);
  get diagnostics v_signals = row_count;

  delete from public.participant_races pr
  using public.races r
  where r.id = pr.race_id
    and r.edition_id = any(v_editions)
    and pr.user_id is null;
  get diagnostics v_rows = row_count;

  -- La Communauté de ces éditions (0119). Les signalements d'abord : effacer un
  -- sujet efface ses réponses, et un signalement sans cible enfreindrait sa
  -- contrainte. Réponses, « utile » et avis suivent le sujet en cascade.
  -- Un retour publié reste (0129) : ses réponses et leurs signalements, non.
  delete from public.community_reports rp
  using public.community_threads t
  where t.edition_id = any(v_editions)
    and (
      (rp.thread_id = t.id and not private.is_published_review_thread(t.id))
      or rp.post_id in (select p.id from public.community_posts p where p.thread_id = t.id)
    );
  get diagnostics v_community_reports = row_count;

  delete from public.community_posts p
  using public.community_threads t
  where p.thread_id = t.id
    and t.edition_id = any(v_editions)
    and private.is_published_review_thread(t.id);
  get diagnostics v_review_replies = row_count;

  delete from public.community_threads t
  where t.edition_id = any(v_editions)
    and not private.is_published_review_thread(t.id);
  get diagnostics v_community_threads = row_count;

  delete from private.audit_logs where created_at < p_now - interval '1 year';
  get diagnostics v_audit = row_count;

  return jsonb_build_object(
    'accountsDeleted', v_deleted,
    'deletionsCancelled', v_cancelled,
    'deletionsBlocked', v_blocked,
    'deletionsAwaitingNotice', v_awaiting,
    'inactivityNotices', v_notices,
    'participantRows', v_rows,
    'demographics', v_demographics,
    'performanceSignals', v_signals,
    'communityReports', v_community_reports,
    'communityThreads', v_community_threads,
    'communityReviewReplies', v_review_replies,
    'auditLogs', v_audit
  );
end;
$$;

revoke all on function private.purge_expired_data(timestamptz) from public, anon, authenticated;

-- ============================================================
-- 8. export_my_data : les retours publiés
-- ============================================================

-- Même export qu'en 0121, plus les publications de ses bilans.
create or replace function public.export_my_data()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_races uuid[];
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  v_races := array(select id from public.participant_races where user_id = v_user);

  return jsonb_build_object(
    'exportedAt', now(),
    'account', (select to_jsonb(u) from public.users u where u.id = v_user),
    'trailProfile', (select to_jsonb(t) from public.trail_profiles t where t.user_id = v_user),
    'participations', coalesce((
      select jsonb_agg(
        to_jsonb(pr) || jsonb_build_object(
          'race', (select jsonb_build_object('id', r.id, 'name', r.name) from public.races r where r.id = pr.race_id),
          'settings', (select jsonb_agg(to_jsonb(s)) from public.participant_race_settings s where s.participant_race_id = pr.id),
          'plans', (
            select jsonb_agg(
              (to_jsonb(p) - 'input_hash') || jsonb_build_object(
                'waypoints', (select jsonb_agg(to_jsonb(w) order by w.sort_order) from public.plan_waypoints w where w.race_plan_id = p.id),
                'segments', (select jsonb_agg(to_jsonb(sg)) from public.plan_segments sg where sg.race_plan_id = p.id),
                'nutrition', (
                  select jsonb_agg(
                    (to_jsonb(n) - 'input_hash') || jsonb_build_object(
                      'waypoints', (
                        select jsonb_agg(
                          to_jsonb(nw) || jsonb_build_object(
                            'items', (select jsonb_agg(to_jsonb(ni)) from public.nutrition_waypoint_items ni where ni.nutrition_waypoint_id = nw.id)
                          ) order by nw.sort_order)
                        from public.nutrition_waypoints nw where nw.nutrition_plan_id = n.id
                      ),
                      'conditions', (
                        select jsonb_agg(
                          to_jsonb(nc) || jsonb_build_object(
                            'ranges', (select jsonb_agg(to_jsonb(ncr) order by ncr.start_elapsed_seconds) from public.nutrition_condition_ranges ncr where ncr.nutrition_condition_id = nc.id)
                          ) order by nc.condition_type)
                        from public.nutrition_conditions nc where nc.nutrition_plan_id = n.id
                      )
                    ))
                  from public.nutrition_plans n where n.race_plan_id = p.id
                )
              ) order by p.version)
            from public.race_plans p where p.participant_race_id = pr.id
          ),
          'equipment', (select jsonb_agg(to_jsonb(e)) from public.participant_equipment e where e.participant_race_id = pr.id),
          'bags', (
            select jsonb_agg(to_jsonb(b) || jsonb_build_object(
              'items', (select jsonb_agg(to_jsonb(bi)) from public.bag_items bi where bi.bag_id = b.id)))
            from public.bags b where b.participant_race_id = pr.id
          ),
          'bag_suggestions_dismissed', (
            select jsonb_agg(d.suggestion_key order by d.created_at)
            from public.bag_suggestion_dismissals d where d.participant_race_id = pr.id
          ),
          'tasks', (select jsonb_agg(to_jsonb(tk)) from public.tasks tk where tk.participant_race_id = pr.id),
          'assistants', (
            select jsonb_agg(to_jsonb(a) || jsonb_build_object(
              'assignments', (
                select jsonb_agg(to_jsonb(aa) || jsonb_build_object(
                  'items', (select jsonb_agg(to_jsonb(ai)) from public.assistance_items ai where ai.assistance_assignment_id = aa.id)))
                from public.assistance_assignments aa where aa.assistant_id = a.id)))
            from public.race_assistants a where a.participant_race_id = pr.id
          ),
          'emergencyContacts', (select jsonb_agg(to_jsonb(ec)) from public.emergency_contacts ec where ec.participant_race_id = pr.id),
          'aidNotes', (select jsonb_agg(to_jsonb(an)) from public.participant_aid_notes an where an.participant_race_id = pr.id),
          'postRaceReviews', (select jsonb_agg(to_jsonb(rv)) from public.post_race_reviews rv where rv.participant_race_id = pr.id),
          'repereEstimates', (select jsonb_agg(to_jsonb(re)) from public.repere_estimates re where re.participant_race_id = pr.id),
          'importedByOrganizer', jsonb_build_object(
            'demographics', (select to_jsonb(d) from private.participant_demographics d where d.participant_race_id = pr.id),
            'performanceSignals', (select jsonb_agg(to_jsonb(ps)) from private.participant_performance_signals ps where ps.participant_race_id = pr.id)
          )
        ) order by pr.created_at)
      from public.participant_races pr where pr.id = any(v_races)
    ), '[]'::jsonb),
    'outings', coalesce((
      select jsonb_agg(to_jsonb(o) || jsonb_build_object(
        'waypoints', (select jsonb_agg(to_jsonb(ow)) from public.outing_waypoints ow where ow.outing_id = o.id),
        'equipment', (select jsonb_agg(to_jsonb(oe)) from public.outing_equipment oe where oe.outing_id = o.id),
        'feedback', (select jsonb_agg(to_jsonb(ofb)) from public.outing_feedback ofb where ofb.outing_id = o.id),
        'nutrition', (select to_jsonb(n) - 'input_hash' from public.nutrition_plans n where n.outing_id = o.id)
      ) order by o.created_at)
      from public.outings o where o.user_id = v_user
    ), '[]'::jsonb),
    'nutritionProducts', (select jsonb_agg(to_jsonb(np)) from public.user_nutrition_products np where np.user_id = v_user),
    'libraryTemplates', (select jsonb_agg(to_jsonb(lt)) from public.library_templates lt where lt.user_id = v_user),
    'equipmentLibrary', (select jsonb_agg(to_jsonb(ei) order by ei.label) from public.user_equipment_items ei where ei.user_id = v_user),
    'conversations', (
      select jsonb_agg(to_jsonb(c) || jsonb_build_object(
        'messages', (select jsonb_agg(to_jsonb(m) order by m.created_at) from public.pluka_messages m where m.conversation_id = c.id)))
      from public.pluka_conversations c where c.user_id = v_user
    ),
    'community', jsonb_build_object(
      'threads', (select jsonb_agg(to_jsonb(th)) from public.community_threads th where th.author_user_id = v_user),
      'posts', (select jsonb_agg(to_jsonb(po)) from public.community_posts po where po.author_user_id = v_user),
      'reactions', (select jsonb_agg(to_jsonb(cr)) from public.community_reactions cr where cr.user_id = v_user),
      'reports', (select jsonb_agg(to_jsonb(rp)) from public.community_reports rp where rp.reporter_user_id = v_user),
      'reviewPublications', (
        select jsonb_agg(to_jsonb(pp))
        from public.post_race_review_publications pp
        join public.post_race_reviews rv on rv.id = pp.review_id
        join public.participant_races pr on pr.id = rv.participant_race_id
        where pr.user_id = v_user
      )
    ),
    'access', jsonb_build_object(
      'entitlements', (select jsonb_agg(to_jsonb(en)) from public.entitlements en where en.user_id = v_user),
      'betaAccess', (select jsonb_agg(to_jsonb(bg)) from public.beta_access_grants bg where bg.user_id = v_user),
      'purchases', (select jsonb_agg(to_jsonb(pu)) from public.purchases pu where pu.user_id = v_user),
      'usage', (select jsonb_agg(to_jsonb(us)) from public.entitlement_usage us where us.user_id = v_user)
    ),
    'repereCalibration', (select jsonb_agg(to_jsonb(rc)) from public.repere_calibration_pairs rc where rc.user_id = v_user),
    'organizations', (
      select jsonb_agg(jsonb_build_object('organizationId', m.organization_id, 'name', o.name, 'role', m.role, 'since', m.created_at))
      from public.organization_members m join public.organizations o on o.id = m.organization_id
      where m.user_id = v_user
    )
  );
end;
$$;

commit;
