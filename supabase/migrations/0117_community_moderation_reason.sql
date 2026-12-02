-- PLUKA — Le motif d'un masquage, montré à son auteur
-- File target: supabase/migrations/0117_community_moderation_reason.sql
-- Référence : 03_PRIVACY_RLS §55 ; 05_ROUTES_FLOWS §6.5 ; migrations 0029,
-- 0116 ; décision du 2026-12-02 ; règlement (UE) 2022/2065 (DSA), art. 17.
--
-- POURQUOI
--
-- Un hébergeur qui restreint la visibilité d'un contenu en donne les raisons
-- à son auteur (DSA, art. 17). Jusqu'ici l'auteur voyait « Masqué par la
-- modération », sans motif : la décision n'était écrite nulle part.
--
-- CE QUE CETTE MIGRATION FAIT
--
-- 1. Un sujet ou une réponse masqué garde son motif — l'un des motifs de
--    signalement (`report_reason`) — et, au besoin, une précision de la
--    modération (500 caractères au plus). Rétablir les efface.
-- 2. `hide_community_content` prend le motif et la précision. Masquer un
--    contenu en ligne sans motif est refusé (`22023 REASON_REQUIRED`) ; clore
--    les signalements d'un contenu déjà masqué ou supprimé n'en demande pas.
--    Le journal garde le motif, jamais la précision : c'est du texte libre
--    (§92).
-- 3. La console PLUKA (0029) masque un contenu signalé avec le motif du
--    signalement traité.
-- 4. `community_thread_read` rend le motif et la précision d'un contenu
--    masqué, à qui le voit encore : son auteur et la modération.
--    `community_moderation_item` les rend à la file de modération.
--
-- Un contenu masqué avant cette migration n'a pas de motif : l'écran le dit
-- « non précisé » plutôt que d'en inventer un.

begin;

-- ============================================================
-- 1. Le motif et la précision
-- ============================================================

alter table public.community_threads
  add column hidden_reason public.report_reason,
  add column hidden_note text,
  add constraint community_threads_hidden_note_length
    check (hidden_note is null or char_length(hidden_note) between 1 and 500);

alter table public.community_posts
  add column hidden_reason public.report_reason,
  add column hidden_note text,
  add constraint community_posts_hidden_note_length
    check (hidden_note is null or char_length(hidden_note) between 1 and 500);

comment on column public.community_threads.hidden_reason is
  'Motif du masquage par la modération, montré à l''auteur (DSA art. 17). Nul hors masquage, ou masqué avant 0117.';
comment on column public.community_posts.hidden_reason is
  'Motif du masquage par la modération, montré à l''auteur (DSA art. 17). Nul hors masquage, ou masqué avant 0117.';

-- ============================================================
-- 2. Masquer, avec un motif
-- ============================================================

-- La forme change : l'ancienne signature disparaît, pour qu'aucun appel ne
-- masque encore sans motif.
drop function public.hide_community_content(uuid, uuid);

create function public.hide_community_content(
  p_thread_id uuid default null,
  p_post_id uuid default null,
  p_reason public.report_reason default null,
  p_note text default null
)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  v_closed uuid[];
  v_to public.community_content_status;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v from private.lock_community_target(p_thread_id, p_post_id, 'hide_community_content');

  if v.status = 'published' and p_reason is null then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'NOTE_TOO_LONG' using errcode = '22023';
  end if;

  v_to := case when v.status = 'published' then 'hidden' else v.status end;
  if v.status = 'published' then
    if v.kind = 'post' then
      update public.community_posts p
      set status = 'hidden', hidden_reason = p_reason, hidden_note = v_note
      where p.id = v.target_id;
    else
      update public.community_threads t
      set status = 'hidden', hidden_reason = p_reason, hidden_note = v_note
      where t.id = v.target_id;
    end if;
  end if;

  -- Masquer un sujet retire ses réponses de la lecture : leurs signalements
  -- se closent avec lui, sans quoi la même décision se prendrait deux fois.
  with closed as (
    update public.community_reports r
    set status = 'resolved', resolved_at = now()
    where r.status in ('open', 'reviewed')
      and (
        (v.kind = 'post' and r.post_id = v.target_id)
        or (
          v.kind = 'thread'
          and (
            r.thread_id = v.target_id
            or r.post_id in (
              select p.id from public.community_posts p where p.thread_id = v.target_id
            )
          )
        )
      )
    returning r.id
  )
  select coalesce(array_agg(id order by id), '{}') into v_closed from closed;

  if v.status <> 'published' and coalesce(array_length(v_closed, 1), 0) = 0 then
    return 0;
  end if;

  perform private.record_audit(
    'community.hide',
    case v.kind when 'post' then 'community_posts' else 'community_threads' end,
    v.target_id,
    jsonb_build_object(
      'editionId', v.edition_id,
      'statusFrom', v.status,
      'statusTo', v_to,
      'reason', case when v.status = 'published' then p_reason end,
      'closedReportIds', to_jsonb(v_closed)
    )
  );

  return coalesce(array_length(v_closed, 1), 0);
end;
$$;

comment on function public.hide_community_content(uuid, uuid, public.report_reason, text) is
  'Masque un sujet ou une reponse avec un motif (et une precision facultative) montres a son auteur, et clot ses signalements ouverts (ceux des reponses d''un sujet aussi), sous une entree d''audit. Rend le nombre de signalements clos.';

revoke all on function public.hide_community_content(uuid, uuid, public.report_reason, text)
  from public, anon;
grant execute on function public.hide_community_content(uuid, uuid, public.report_reason, text)
  to authenticated;

-- ============================================================
-- 3. Rétablir efface le motif
-- ============================================================

create or replace function public.restore_community_content(
  p_thread_id uuid default null,
  p_post_id uuid default null
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v record;
begin
  select * into v from private.lock_community_target(p_thread_id, p_post_id, 'restore_community_content');

  if v.status = 'published' then
    return;
  end if;
  -- Supprimé par son auteur : il a disparu pour tous, sans retour (§55).
  if v.status <> 'hidden' then
    raise exception 'NOT_HIDDEN' using errcode = '55000';
  end if;

  if v.kind = 'post' then
    update public.community_posts p
    set status = 'published', hidden_reason = null, hidden_note = null
    where p.id = v.target_id;
  else
    update public.community_threads t
    set status = 'published', hidden_reason = null, hidden_note = null
    where t.id = v.target_id;
  end if;

  perform private.record_audit(
    'community.restore',
    case v.kind when 'post' then 'community_posts' else 'community_threads' end,
    v.target_id,
    jsonb_build_object('editionId', v.edition_id, 'statusFrom', 'hidden', 'statusTo', 'published')
  );
end;
$$;

-- ============================================================
-- 4. La console PLUKA masque avec le motif du signalement
-- ============================================================

-- Même geste qu'en 0029 ; seul le motif s'ajoute, celui du signalement traité.
create or replace function public.admin_hide_reported_content(p_report_id uuid)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_report record;
  v_kind text;
  v_target_id uuid;
  v_from public.community_content_status;
  v_to public.community_content_status;
  v_closed uuid[];
begin
  perform private.assert_pluka_admin('admin_hide_reported_content');

  select r.id, r.status, r.thread_id, r.post_id, r.reason into v_report
  from public.community_reports r
  where r.id = p_report_id
  for update;

  if not found then
    raise exception 'signalement introuvable' using errcode = 'P0002';
  end if;

  if v_report.status not in ('open', 'reviewed') then
    raise exception 'signalement deja traite (%)', v_report.status
      using errcode = '55000';
  end if;

  if v_report.post_id is not null then
    v_kind := 'post';
    v_target_id := v_report.post_id;

    select p.status into v_from
    from public.community_posts p
    where p.id = v_target_id
    for update;
  else
    v_kind := 'thread';
    v_target_id := v_report.thread_id;

    select t.status into v_from
    from public.community_threads t
    where t.id = v_target_id
    for update;
  end if;

  if v_from is null then
    raise exception 'le contenu signale n''existe plus' using errcode = '55000';
  end if;

  v_to := case when v_from = 'published' then 'hidden' else v_from end;

  if v_from = 'published' then
    if v_kind = 'post' then
      update public.community_posts
      set status = 'hidden', hidden_reason = v_report.reason, hidden_note = null
      where id = v_target_id;
    else
      update public.community_threads
      set status = 'hidden', hidden_reason = v_report.reason, hidden_note = null
      where id = v_target_id;
    end if;
  end if;

  with closed as (
    update public.community_reports r
    set status = 'resolved', resolved_at = now()
    where r.status in ('open', 'reviewed')
      and (
        (v_kind = 'post' and r.post_id = v_target_id)
        or (
          v_kind = 'thread'
          and (
            r.thread_id = v_target_id
            or r.post_id in (select p.id from public.community_posts p where p.thread_id = v_target_id)
          )
        )
      )
    returning r.id
  )
  select coalesce(array_agg(id order by id), '{}') into v_closed from closed;

  perform private.record_audit(
    'report.hide_content',
    'community_reports',
    p_report_id,
    jsonb_build_object(
      'targetKind', v_kind,
      'targetId', v_target_id,
      'contentStatusFrom', v_from,
      'contentStatusTo', v_to,
      'reason', case when v_from = 'published' then v_report.reason end,
      'closedReportIds', to_jsonb(v_closed)
    )
  );

  return coalesce(array_length(v_closed, 1), 0);
end;
$$;

-- ============================================================
-- 5. Ce que la modération lit d'un contenu masqué
-- ============================================================

create or replace function private.community_moderation_item(p_thread_id uuid, p_post_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'kind', case when p.id is null then 'thread' else 'post' end,
    'threadId', t.id,
    'postId', p.id,
    'status', v.status,
    'threadTitle', case when t.status = 'deleted' then null else t.title end,
    'body', case when v.status = 'deleted' then null
                 when p.id is null then t.body
                 else p.body end,
    'authorLabel', private.community_author_label(
      case when p.id is null then t.author_user_id else p.author_user_id end
    ),
    'createdAt', case when p.id is null then t.created_at else p.created_at end,
    'changedAt', case when p.id is null then t.updated_at else p.updated_at end,
    'hiddenReason', case when v.status <> 'hidden' then null
                         when p.id is null then t.hidden_reason
                         else p.hidden_reason end,
    'hiddenNote', case when v.status <> 'hidden' then null
                       when p.id is null then t.hidden_note
                       else p.hidden_note end
  )
  from public.community_threads t
  left join public.community_posts p on p.id = p_post_id and p.thread_id = t.id
  cross join lateral (
    select case
      when t.status = 'deleted' then 'deleted'::public.community_content_status
      when p.id is null then t.status
      else p.status
    end as status
  ) v
  where t.id = p_thread_id
    and (p_post_id is null or p.id is not null);
$$;

-- ============================================================
-- 6. Le sujet : le motif à qui voit le contenu masqué
-- ============================================================

-- Même lecture qu'en 0116. Un contenu masqué n'est rendu qu'à son auteur et à
-- la modération : eux seuls reçoivent son motif et sa précision.
create or replace function public.community_thread_read(p_thread_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_thread public.community_threads;
  v_moderator boolean;
  v_posts jsonb;
  v_useful integer;
  v_useful_mine boolean;
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  select * into v_thread from public.community_threads t where t.id = p_thread_id;
  if not found or not private.user_can_read_community_edition(v_thread.edition_id) then
    raise exception 'sujet inaccessible' using errcode = '42501';
  end if;

  v_moderator := private.user_can_moderate_community_edition(v_thread.edition_id);
  if v_thread.status = 'deleted'
    or (v_thread.status = 'hidden' and v_thread.author_user_id is distinct from v_user and not v_moderator)
  then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'authorLabel', private.community_author_label(p.author_user_id),
      'authorAvatar', private.community_author_avatar(p.author_user_id),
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
    'authorLabel', private.community_author_label(v_thread.author_user_id),
    'authorAvatar', private.community_author_avatar(v_thread.author_user_id),
    'isMine', coalesce(v_thread.author_user_id = v_user, false),
    'status', v_thread.status,
    'createdAt', v_thread.created_at,
    'usefulCount', v_useful,
    'usefulByMe', v_useful_mine,
    'canReply', v_thread.status = 'published'
      and private.user_participates_in_edition(v_thread.edition_id),
    'canModerate', v_moderator,
    'openReportCount', case when v_moderator then (
      select count(*) from public.community_reports r
      where r.thread_id = v_thread.id and r.status in ('open', 'reviewed')
    ) else 0 end,
    'hiddenReason', case when v_thread.status = 'hidden' then v_thread.hidden_reason end,
    'hiddenNote', case when v_thread.status = 'hidden' then v_thread.hidden_note end,
    'posts', v_posts
  );
end;
$$;

commit;
