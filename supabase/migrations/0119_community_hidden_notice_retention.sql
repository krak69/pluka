-- PLUKA — Prévenir l'auteur d'un contenu masqué, et borner la Communauté
-- File target: supabase/migrations/0119_community_hidden_notice_retention.sql
-- Référence : 03_PRIVACY_RLS §55, §93 ; 05_ROUTES_FLOWS §6.5 ; migrations 0015,
-- 0077, 0079, 0117 ; décisions du 2026-12-02 ; règlement (UE) 2022/2065
-- (DSA), art. 17.
--
-- 1. L'E-MAIL À L'AUTEUR
--
-- 0117 montre le motif d'un masquage sous le contenu ; l'auteur ne l'apprend
-- qu'en revenant. Un e-mail le prévient au moment du masquage (DSA, art. 17 :
-- la raison est donnée « au plus tard » quand la restriction est imposée).
--
-- Un déclencheur, et non chaque fonction de masquage : le passage
-- `published → hidden` d'un sujet ou d'une réponse, d'où qu'il vienne
-- (organisation, console PLUKA), ouvre un avis et un événement outbox dans la
-- même transaction (AGENTS §33). Le worker réclame l'avis, lit le motif et la
-- précision au moment d'envoyer — rien de ce texte libre ne passe par
-- l'outbox —, envoie, puis clôt. Un contenu rétabli ou supprimé avant l'envoi
-- annule l'avis : on ne prévient pas d'un masquage qui n'existe plus. Un
-- contenu dont l'auteur a supprimé son compte n'a personne à prévenir.
--
-- 2. LA DURÉE DE CONSERVATION
--
-- Décision du 2026-12-02 : la Communauté d'une édition — sujets, réponses,
-- « utile », signalements, avis — est effacée 12 mois après la fin de
-- l'édition, comme la liste d'inscrits que l'organisation a transmise (0077).
-- La purge de la nuit s'en charge. L'édition suivante a sa propre Communauté.

begin;

-- ============================================================
-- 1. Les avis de masquage
-- ============================================================

create table private.community_moderation_notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  thread_id uuid not null references public.community_threads(id) on delete cascade,
  post_id uuid references public.community_posts(id) on delete cascade,
  status text not null default 'pending'
    constraint community_moderation_notices_status
      check (status in ('pending', 'sent', 'failed', 'cancelled')),
  attempts integer not null default 0
    constraint community_moderation_notices_attempts check (attempts >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

comment on table private.community_moderation_notices is
  'Un e-mail a l''auteur d''un contenu masque par la moderation (0119, DSA art. 17). Ni motif ni precision : le worker les lit au moment d''envoyer.';

create index ix_community_moderation_notices_user
  on private.community_moderation_notices (user_id);
create index ix_community_moderation_notices_thread
  on private.community_moderation_notices (thread_id);

revoke all on table private.community_moderation_notices from public, anon, authenticated;

/*
 * Un sujet ou une réponse passe `published → hidden` : un avis à son auteur,
 * et l'événement qui le portera jusqu'au worker. Rien n'est envoyé ici.
 */
create or replace function private.queue_community_hidden_notice()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_notice uuid;
  v_thread uuid;
  v_post uuid;
begin
  -- Compte supprimé (0078) : personne à prévenir.
  if new.author_user_id is null then
    return new;
  end if;

  if tg_table_name = 'community_posts' then
    v_thread := new.thread_id;
    v_post := new.id;
  else
    v_thread := new.id;
    v_post := null;
  end if;

  insert into private.community_moderation_notices (user_id, thread_id, post_id)
  values (new.author_user_id, v_thread, v_post)
  returning id into v_notice;

  insert into private.outbox_events
    (event_type, aggregate_type, aggregate_id, payload, idempotency_key)
  values (
    'email.community_hidden',
    case when v_post is null then 'community_thread' else 'community_post' end,
    coalesce(v_post, v_thread),
    jsonb_build_object('communityNoticeId', v_notice),
    'email.community_hidden:' || v_notice::text
  );

  return new;
end;
$$;

revoke all on function private.queue_community_hidden_notice() from public;

create trigger trg_community_threads_hidden_notice
  after update of status on public.community_threads
  for each row
  when (old.status = 'published' and new.status = 'hidden')
  execute function private.queue_community_hidden_notice();

create trigger trg_community_posts_hidden_notice
  after update of status on public.community_posts
  for each row
  when (old.status = 'published' and new.status = 'hidden')
  execute function private.queue_community_hidden_notice();

-- ============================================================
-- 2. L'envoi, par le worker
-- ============================================================

/*
 * Réclamer un avis : il doit être en attente, et son contenu encore masqué.
 * Sinon il s'annule. Le motif, la précision et un extrait se lisent ici, au
 * dernier moment : ce sont ceux que l'auteur verra s'il ouvre le lien.
 */
create or replace function public.worker_claim_community_notice(p_notice_id uuid)
returns table (
  sendable boolean,
  recipient_email text,
  first_name text,
  kind text,
  thread_id uuid,
  post_id uuid,
  thread_title text,
  excerpt text,
  reason public.report_reason,
  note text,
  attempt integer
)
language plpgsql security definer set search_path = '' as $$
declare
  v_notice private.community_moderation_notices%rowtype;
  v_status public.community_content_status;
  v_title text;
  v_body text;
  v_reason public.report_reason;
  v_note text;
begin
  select * into v_notice from private.community_moderation_notices n
  where n.id = p_notice_id for update;

  if not found or v_notice.status <> 'pending' then
    return query select false, null::text, null::text, null::text, null::uuid, null::uuid,
      null::text, null::text, null::public.report_reason, null::text, 0;
    return;
  end if;

  if v_notice.post_id is null then
    select t.status, t.title, t.body, t.hidden_reason, t.hidden_note
    into v_status, v_title, v_body, v_reason, v_note
    from public.community_threads t where t.id = v_notice.thread_id;
  else
    select p.status, t.title, p.body, p.hidden_reason, p.hidden_note
    into v_status, v_title, v_body, v_reason, v_note
    from public.community_posts p
    join public.community_threads t on t.id = p.thread_id
    where p.id = v_notice.post_id;
  end if;

  -- Rétabli, ou supprimé par son auteur, avant l'envoi : plus rien à dire.
  if v_status is distinct from 'hidden' then
    update private.community_moderation_notices n
    set status = 'cancelled'
    where n.id = p_notice_id;
    return query select false, null::text, null::text, null::text, null::uuid, null::uuid,
      null::text, null::text, null::public.report_reason, null::text, 0;
    return;
  end if;

  update private.community_moderation_notices n
  set attempts = n.attempts + 1
  where n.id = p_notice_id;

  return query select
    u.email is not null,
    u.email::text,
    u.first_name,
    case when v_notice.post_id is null then 'thread' else 'post' end,
    v_notice.thread_id,
    v_notice.post_id,
    v_title,
    left(coalesce(v_body, ''), 280),
    v_reason,
    v_note,
    v_notice.attempts + 1
  from public.users u where u.id = v_notice.user_id;
end;
$$;

create or replace function public.worker_complete_community_notice(p_notice_id uuid)
returns void
language sql security definer set search_path = '' as $$
  update private.community_moderation_notices n
  set status = 'sent', sent_at = now(), last_error = null
  where n.id = p_notice_id and n.status = 'pending';
$$;

create or replace function public.worker_fail_community_notice(
  p_notice_id uuid, p_error text, p_abandon boolean
)
returns void
language sql security definer set search_path = '' as $$
  update private.community_moderation_notices n
  set last_error = left(p_error, 500),
      status = case when p_abandon then 'failed' else 'pending' end
  where n.id = p_notice_id and n.status = 'pending';
$$;

revoke all on function public.worker_claim_community_notice(uuid) from public, anon, authenticated;
revoke all on function public.worker_complete_community_notice(uuid) from public, anon, authenticated;
revoke all on function public.worker_fail_community_notice(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.worker_claim_community_notice(uuid) to service_role;
grant execute on function public.worker_complete_community_notice(uuid) to service_role;
grant execute on function public.worker_fail_community_notice(uuid, text, boolean) to service_role;

-- ============================================================
-- 3. La purge de la nuit efface aussi la Communauté des éditions passées
-- ============================================================

-- Même purge qu'en 0079 ; seule la Communauté s'ajoute, sur les mêmes éditions.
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
  delete from public.community_reports rp
  using public.community_threads t
  where t.edition_id = any(v_editions)
    and (
      rp.thread_id = t.id
      or rp.post_id in (select p.id from public.community_posts p where p.thread_id = t.id)
    );
  get diagnostics v_community_reports = row_count;

  delete from public.community_threads t where t.edition_id = any(v_editions);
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
    'auditLogs', v_audit
  );
end;
$$;

revoke all on function private.purge_expired_data(timestamptz) from public, anon, authenticated;

commit;
