-- PLUKA V1 — Demande de présentation organisateur (formulaire de pluka.run/organisateurs)
-- File target: supabase/migrations/0152_presentation_requests.sql
-- Référence : docs/01_ARCHITECTURE.md §4.1 · migration 0052 · AGENTS §31, §32, §33, §62
--
-- DÉCISION PRODUIT DU 2026-12-13
--
-- Le formulaire « Parler de mon événement » n'avait aucune destination. Il
-- reprend le chemin du formulaire de contact d'un site (0052) : le site public
-- dépose la demande dans une file privée, le worker l'envoie à la boîte PLUKA
-- (`Reply-To` à l'organisateur), puis en efface le contenu. Ni clé de service
-- ni clé d'e-mail côté site.
--
-- Rien de la demande ne devient un prospect en base : le contenu n'existe que
-- le temps de l'envoi, la trace sans contenu reste pour la limite de débit.
--
-- `apps/www` ne lit pas la base (01_ARCHITECTURE §4.1). La seule fonction
-- qu'il appelle ici écrit, et ne rend que `sent` ou `limited`.
--
-- L'empreinte d'IP réutilise `private.contact_ip_hash` (0052) : même sel du
-- jour, même règle — jamais l'IP en clair.

begin;

-- ============================================================
-- 01. La trace, sans contenu
-- ============================================================

create table private.presentation_request_attempts (
  id bigserial primary key,
  -- Empreinte d'IP salée par la base, sel tournant : jamais l'IP.
  ip_hash text not null check (char_length(ip_hash) between 16 and 128),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  created_at timestamptz not null default now()
);

create index presentation_request_attempts_ip_idx
  on private.presentation_request_attempts (ip_hash, created_at);
create index presentation_request_attempts_created_idx
  on private.presentation_request_attempts (created_at);

comment on table private.presentation_request_attempts is
  'Trace des demandes de présentation organisateur : ni nom, ni adresse, ni message.';

-- ============================================================
-- 02. La file des demandes
-- ============================================================

create table private.presentation_requests (
  id uuid primary key default gen_random_uuid(),
  attempt_id bigint not null references private.presentation_request_attempts(id) on delete cascade,
  event_name text not null check (char_length(btrim(event_name)) between 1 and 160),
  contact_name text not null check (char_length(btrim(contact_name)) between 1 and 160),
  contact_email extensions.citext not null check (
    char_length(contact_email) <= 254 and contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  -- Saisie libre (« 1 200 », « environ 800 ») : transmise telle quelle, jamais calculée.
  expected_participants text check (expected_participants is null or char_length(expected_participants) <= 40),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  send_attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now()
);

comment on table private.presentation_requests is
  'Demandes de présentation en attente d''envoi. Le worker les efface une fois envoyées ou abandonnées.';

/*
 * Déposer une demande depuis le site public.
 *
 * Rend `sent` si la demande est en file, `limited` si la limite de débit est
 * atteinte. Limites : 3 demandes par heure et par empreinte, 30 par heure en
 * tout. Seuils anti-abus, pas règle produit : ils se règlent ici.
 */
create or replace function public.submit_presentation_request(
  p_client_ip text,
  p_event_name text,
  p_contact_name text,
  p_contact_email text,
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
  -- Ménage au passage : rien de ce formulaire ne se garde longtemps.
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
    (attempt_id, event_name, contact_name, contact_email, expected_participants, body)
  values (
    v_attempt_id,
    btrim(p_event_name),
    btrim(p_contact_name),
    btrim(p_contact_email),
    nullif(btrim(coalesce(p_expected_participants, '')), ''),
    btrim(p_body)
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

-- ============================================================
-- 03. Le worker envoie, puis efface
-- ============================================================

/*
 * La demande à envoyer, ou `sendable = false` si elle n'existe plus (déjà
 * envoyée, abandonnée, effacée) : un message pgmq rejoué s'arrête là.
 */
create or replace function public.worker_claim_presentation_request(p_request_id uuid)
returns table (
  sendable boolean,
  event_name text,
  contact_name text,
  contact_email text,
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
    return query select false, null::text, null::text, null::text, null::text, null::text, 0;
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
    v_request.expected_participants,
    v_request.body,
    v_request.send_attempts + 1;
end;
$$;

create or replace function public.worker_complete_presentation_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update private.presentation_request_attempts a set status = 'sent'
  from private.presentation_requests r
  where r.id = p_request_id and a.id = r.attempt_id;

  delete from private.presentation_requests r where r.id = p_request_id;
end;
$$;

/*
 * Un envoi en échec. `p_abandon` : le contenu est effacé et la trace marquée
 * `failed`. Sinon l'erreur est notée pour la relance. Rend le nombre d'envois
 * tentés.
 */
create or replace function public.worker_fail_presentation_request(
  p_request_id uuid,
  p_error text,
  p_abandon boolean
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_attempts integer;
begin
  select r.send_attempts into v_attempts from private.presentation_requests r
  where r.id = p_request_id;

  if p_abandon then
    update private.presentation_request_attempts a set status = 'failed'
    from private.presentation_requests r
    where r.id = p_request_id and a.id = r.attempt_id;

    delete from private.presentation_requests r where r.id = p_request_id;
  else
    update private.presentation_requests r set last_error = left(p_error, 500)
    where r.id = p_request_id;
  end if;

  return coalesce(v_attempts, 0);
end;
$$;

-- ============================================================
-- 04. Droits d'exécution
-- ============================================================

revoke all on function public.submit_presentation_request(text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_presentation_request(text, text, text, text, text, text)
  to anon, authenticated;

revoke all on function public.worker_claim_presentation_request(uuid) from public, anon, authenticated;
revoke all on function public.worker_complete_presentation_request(uuid) from public, anon, authenticated;
revoke all on function public.worker_fail_presentation_request(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.worker_claim_presentation_request(uuid) to service_role;
grant execute on function public.worker_complete_presentation_request(uuid) to service_role;
grant execute on function public.worker_fail_presentation_request(uuid, text, boolean) to service_role;

commit;
