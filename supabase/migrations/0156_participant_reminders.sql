-- PLUKA V1 — Relancer les participants invités qui n'ont pas activé PLUKA
-- File target: supabase/migrations/0156_participant_reminders.sql
-- Référence : migrations 0069 (invitations), 0075 (refus de contact), 0076 (15 ans),
--             0086 (réclamation worker) · AGENTS §9, §32 · 03_PRIVACY_RLS §91
--
-- DÉCISION PRODUIT DU 2026-12-14
--
-- Une relance est un geste, jamais une cadence : l'organisation (owner, admin)
-- ou l'équipe PLUKA la déclenche. Elle part vers les participants dont la
-- dernière invitation est partie il y a au moins 7 jours, sans réponse, et pas
-- plus de 3 fois par participant. Jamais après le départ de l'épreuve, jamais
-- vers une adresse qui a refusé d'être contactée, jamais sous 15 ans.
--
-- Une relance est une nouvelle invitation, marquée `reminder` : l'ancien lien
-- est révoqué, un nouveau part, et l'e-mail dit qu'il s'agit d'un rappel. Le
-- nombre de relances se compte sur ces lignes : un participant relancé 3 fois
-- ne l'est plus, même si l'organisation réinvite à la main entre-temps.

begin;

alter table public.participant_invitations
  add column reminder boolean not null default false;

comment on column public.participant_invitations.reminder is
  'Invitation envoyée comme relance d''une précédente (0156).';

-- ============================================================
-- 01. Qui peut être relancé
-- ============================================================
-- Les mêmes exclusions qu'une invitation (0069, 0075, 0076), plus : une
-- invitation partie, encore valide, sans erreur d'envoi, il y a 7 jours au
-- moins ; moins de 3 relances déjà faites.
create or replace function private.participant_reminder_targets(p_edition_id uuid)
returns table (participant_race_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select pr.id
  from public.participant_races pr
  join public.races r on r.id = pr.race_id
  join public.editions ed on ed.id = r.edition_id
  join public.events e on e.id = ed.event_id
  where r.edition_id = p_edition_id
    and pr.status = 'active'
    and pr.user_id is null
    and pr.invite_email is not null
    and r.status = 'published'
    and r.start_datetime > now()
    and not exists (
      select 1 from private.participant_demographics d
      where d.participant_race_id = pr.id
        and d.birth_date is not null
        and d.birth_date > (current_date - interval '15 years')::date
    )
    and not exists (
      select 1 from private.participant_contact_optouts o
      where o.organization_id = e.organization_id
        and o.email = pr.invite_email
    )
    and exists (
      select 1 from public.participant_invitations i
      where i.participant_race_id = pr.id
        and i.status = 'sent'
        and i.expires_at > now()
        and i.last_send_error is null
        and i.sent_at <= now() - interval '7 days'
    )
    -- Pas d'invitation plus récente (en cours d'envoi, ou partie depuis moins de 7 jours).
    and not exists (
      select 1 from public.participant_invitations i
      where i.participant_race_id = pr.id
        and i.status in ('pending', 'sent')
        and (i.sent_at is null or i.sent_at > now() - interval '7 days')
    )
    and (
      select count(*) from public.participant_invitations i
      where i.participant_race_id = pr.id and i.reminder
    ) < 3;
$$;

revoke all on function private.participant_reminder_targets(uuid) from public, anon, authenticated;

-- ============================================================
-- 02. Combien peuvent l'être, pour le libellé du bouton
-- ============================================================
create or replace function public.org_count_participant_reminders(p_edition_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_can_import_participants(p_edition_id);
  return (select count(*)::integer from private.participant_reminder_targets(p_edition_id));
end;
$$;

revoke all on function public.org_count_participant_reminders(uuid) from public, anon;
grant execute on function public.org_count_participant_reminders(uuid) to authenticated;

-- ============================================================
-- 03. Relancer
-- ============================================================
-- Rend le nombre de relances parties. Rejouer le geste aussitôt ne relance
-- personne : les invitations créées sont en cours d'envoi, donc exclues.
create or replace function public.org_remind_participant_invitations(p_edition_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target record;
  v_invitation_id uuid;
  v_count integer := 0;
begin
  perform private.assert_can_import_participants(p_edition_id);

  for v_target in
    select pr.id, pr.invite_email, r.start_datetime
    from private.participant_reminder_targets(p_edition_id) t
    join public.participant_races pr on pr.id = t.participant_race_id
    join public.races r on r.id = pr.race_id
    order by pr.id
    for update of pr
  loop
    update public.participant_invitations
    set status = 'revoked', revoked_at = now()
    where participant_race_id = v_target.id and status in ('pending', 'sent');

    insert into public.participant_invitations
      (participant_race_id, email, invited_by_user_id, expires_at, reminder)
    values (v_target.id, v_target.invite_email, (select auth.uid()), v_target.start_datetime, true)
    returning id into v_invitation_id;

    insert into private.outbox_events
      (event_type, aggregate_type, aggregate_id, payload, idempotency_key)
    values (
      'email.participant_invitation',
      'participant_invitation',
      v_invitation_id,
      jsonb_build_object('participantInvitationId', v_invitation_id),
      'email.participant_invitation:' || v_invitation_id
    );

    v_count := v_count + 1;
  end loop;

  if v_count > 0 then
    -- Une ligne par geste, jamais d'adresse (03_PRIVACY_RLS §92).
    perform private.record_audit(
      'participant_invitation.remind',
      'editions',
      p_edition_id,
      jsonb_build_object('count', v_count)
    );
  end if;

  return v_count;
end;
$$;

revoke all on function public.org_remind_participant_invitations(uuid) from public, anon;
grant execute on function public.org_remind_participant_invitations(uuid) to authenticated;

-- ============================================================
-- 04. Le worker sait qu'il envoie un rappel
-- ============================================================
drop function public.worker_claim_participant_invitation(uuid, text);

create function public.worker_claim_participant_invitation(
  p_invitation_id uuid,
  p_token_hash text
)
returns table (
  sendable boolean,
  email text,
  first_name text,
  event_name text,
  race_name text,
  organization_name text,
  race_start timestamptz,
  race_timezone text,
  included boolean,
  prepaid boolean,
  attempt integer,
  reminder boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  v_invitation public.participant_invitations%rowtype;
begin
  select * into v_invitation
  from public.participant_invitations i
  where i.id = p_invitation_id
  for update;

  if not found
     or v_invitation.status <> 'pending'
     or v_invitation.expires_at <= now()
     or not exists (
       select 1 from public.participant_races pr
       where pr.id = v_invitation.participant_race_id
         and pr.status = 'active'
         and pr.user_id is null
     ) then
    return query select false, null::text, null::text, null::text, null::text, null::text,
      null::timestamptz, null::text, null::boolean, null::boolean, 0, false;
    return;
  end if;

  update public.participant_invitations
  set token_hash = p_token_hash, send_attempts = send_attempts + 1
  where id = p_invitation_id;

  return query
  select
    true,
    v_invitation.email::text,
    pr.first_name_snapshot,
    e.name,
    r.name,
    o.name,
    r.start_datetime,
    r.timezone::text,
    ed.participants_included,
    exists (
      select 1 from public.partner_sale_lines l
      where l.participant_race_id = pr.id and l.status = 'pending'
    ),
    v_invitation.send_attempts + 1,
    v_invitation.reminder
  from public.participant_races pr
  join public.races r on r.id = pr.race_id
  join public.editions ed on ed.id = r.edition_id
  join public.events e on e.id = ed.event_id
  left join public.organizations o on o.id = e.organization_id
  where pr.id = v_invitation.participant_race_id;
end;
$$;
revoke all on function public.worker_claim_participant_invitation(uuid, text)
  from public, anon, authenticated;
grant execute on function public.worker_claim_participant_invitation(uuid, text) to service_role;

commit;
