-- PLUKA V1 — Demande de présentation organisateur : date de l'édition, message facultatif
-- File target: supabase/migrations/0177_presentation_request_date.sql
-- Référence : migration 0152 · brief SEO du 2026-12-22, « Contact » (organisateurs)
--
-- Le brief fixe le formulaire : nom, e-mail, événement, date, nombre
-- approximatif d'inscrits, message facultatif. 0152 n'avait pas de date et
-- exigeait un message.
--
-- La date est une saisie libre (« 12 juin 2027 », « mi-juin »), transmise
-- telle quelle dans le mail, comme le nombre de participants : PLUKA ne la
-- calcule pas, elle n'est pas un instant du domaine (AGENTS §34 ne s'applique
-- pas à une note de contact). Facultative, comme les participants : un
-- organisateur n'a pas toujours sa date au moment d'écrire.
--
-- Le contenu reste éphémère (0152) : effacé à l'envoi ou à l'abandon.

begin;

alter table private.presentation_requests
  add column event_date text check (event_date is null or char_length(event_date) <= 40);

alter table private.presentation_requests alter column body drop not null;
alter table private.presentation_requests drop constraint presentation_requests_body_check;
alter table private.presentation_requests add constraint presentation_requests_body_check
  check (body is null or char_length(btrim(body)) between 1 and 5000);

comment on column private.presentation_requests.event_date is
  'Date de la prochaine édition, saisie libre transmise telle quelle ; jamais calculée.';

-- La signature change : l'ancienne fonction disparaît, le site appelle la nouvelle.
drop function public.submit_presentation_request(text, text, text, text, text, text);

create function public.submit_presentation_request(
  p_client_ip text,
  p_event_name text,
  p_contact_name text,
  p_contact_email text,
  p_event_date text,
  p_expected_participants text,
  p_body text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_window constant interval := interval '1 hour';
  c_max_per_ip constant integer := 3;
  c_max_total constant integer := 30;
  v_ip_hash text;
  v_attempt_id bigint;
  v_request_id uuid;
begin
  delete from private.presentation_requests r where r.created_at < now() - interval '7 days';
  delete from private.presentation_request_attempts a where a.created_at < now() - interval '30 days';

  v_ip_hash := private.contact_ip_hash(p_client_ip);

  perform pg_advisory_xact_lock(hashtextextended('presentation_request', 0));

  if (select count(*) from private.presentation_request_attempts a
      where a.ip_hash = v_ip_hash and a.created_at > now() - c_window) >= c_max_per_ip
    or (select count(*) from private.presentation_request_attempts a
        where a.created_at > now() - c_window) >= c_max_total then
    return 'limited';
  end if;

  insert into private.presentation_request_attempts (ip_hash)
  values (v_ip_hash)
  returning id into v_attempt_id;

  insert into private.presentation_requests
    (attempt_id, event_name, contact_name, contact_email, event_date, expected_participants, body)
  values (
    v_attempt_id,
    btrim(p_event_name),
    btrim(p_contact_name),
    btrim(p_contact_email),
    nullif(btrim(coalesce(p_event_date, '')), ''),
    nullif(btrim(coalesce(p_expected_participants, '')), ''),
    nullif(btrim(coalesce(p_body, '')), '')
  )
  returning id into v_request_id;

  insert into private.outbox_events
    (event_type, aggregate_type, aggregate_id, payload, idempotency_key)
  values (
    'email.presentation_request',
    'presentation_request',
    v_request_id,
    jsonb_build_object('presentationRequestId', v_request_id),
    'email.presentation_request:' || v_request_id
  );

  return 'sent';
end;
$$;

-- Le type rendu change : la fonction est recréée.
drop function public.worker_claim_presentation_request(uuid);

create function public.worker_claim_presentation_request(p_request_id uuid)
returns table (
  sendable boolean,
  event_name text,
  contact_name text,
  contact_email text,
  event_date text,
  expected_participants text,
  body text,
  attempt integer
)
language plpgsql security definer set search_path = '' as $$
declare
  v_request private.presentation_requests%rowtype;
begin
  select * into v_request from private.presentation_requests r
  where r.id = p_request_id for update;

  if not found then
    return query select false, null::text, null::text, null::text, null::text, null::text,
      null::text, 0;
    return;
  end if;

  update private.presentation_requests r
  set send_attempts = r.send_attempts + 1
  where r.id = p_request_id;

  return query select
    true,
    v_request.event_name,
    v_request.contact_name,
    v_request.contact_email::text,
    v_request.event_date,
    v_request.expected_participants,
    v_request.body,
    v_request.send_attempts + 1;
end;
$$;

revoke all on function public.submit_presentation_request(text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_presentation_request(text, text, text, text, text, text, text)
  to anon, authenticated;

revoke all on function public.worker_claim_presentation_request(uuid) from public, anon, authenticated;
grant execute on function public.worker_claim_presentation_request(uuid) to service_role;

commit;
