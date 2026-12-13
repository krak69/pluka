-- PLUKA V1 — Formulaire de contact de pluka.run/contact
-- File target: supabase/migrations/0153_contact_messages.sql
-- Référence : docs/01_ARCHITECTURE.md §4.1 · docs/05_ROUTES_FLOWS.md §12.9 · migrations 0052, 0152
--
-- DÉCISION PRODUIT DU 2026-12-13
--
-- /contact devient un vrai formulaire, avec un sujet choisi dans une liste
-- fermée. Même chemin que la demande de présentation (0152) : le site dépose
-- le message dans une file privée, le worker l'envoie à la boîte PLUKA
-- (`Reply-To` à l'expéditeur), puis en efface le contenu. La trace sans
-- contenu reste pour la limite de débit.
--
-- Le sujet est une liste fermée : il sert à trier la boîte, rien d'autre.
-- Aucun traitement automatique n'en dépend.

begin;

-- ============================================================
-- 01. La trace, sans contenu
-- ============================================================

create table private.contact_message_attempts (
  id bigserial primary key,
  -- Empreinte d'IP salée par la base, sel tournant : jamais l'IP.
  ip_hash text not null check (char_length(ip_hash) between 16 and 128),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  created_at timestamptz not null default now()
);

create index contact_message_attempts_ip_idx
  on private.contact_message_attempts (ip_hash, created_at);
create index contact_message_attempts_created_idx
  on private.contact_message_attempts (created_at);

comment on table private.contact_message_attempts is
  'Trace des messages du formulaire de contact de pluka.run : ni nom, ni adresse, ni message.';

-- ============================================================
-- 02. La file des messages
-- ============================================================

create table private.contact_messages (
  id uuid primary key default gen_random_uuid(),
  attempt_id bigint not null references private.contact_message_attempts(id) on delete cascade,
  topic text not null check (topic in (
    'question', 'app_issue', 'race_info', 'organizer_space',
    'personal_data', 'report', 'press', 'other'
  )),
  sender_name text check (sender_name is null or char_length(btrim(sender_name)) between 1 and 120),
  sender_email extensions.citext not null check (
    char_length(sender_email) <= 254 and sender_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  send_attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now()
);

comment on table private.contact_messages is
  'Messages du formulaire de contact en attente d''envoi. Le worker les efface une fois envoyés ou abandonnés.';

/*
 * Déposer un message depuis pluka.run/contact.
 *
 * Rend `sent` si le message est en file, `limited` si la limite de débit est
 * atteinte. Limites : 5 messages par heure et par empreinte, 50 par heure en
 * tout. Seuils anti-abus, pas règle produit : ils se règlent ici.
 */
create or replace function public.submit_contact_message(
  p_client_ip text,
  p_topic text,
  p_sender_name text,
  p_sender_email text,
  p_body text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_window constant interval := interval '1 hour';
  c_max_per_ip constant integer := 5;
  c_max_total constant integer := 50;
  v_ip_hash text;
  v_attempt_id bigint;
  v_message_id uuid;
begin
  -- Ménage au passage : rien de ce formulaire ne se garde longtemps.
  delete from private.contact_messages m where m.created_at < now() - interval '7 days';
  delete from private.contact_message_attempts a where a.created_at < now() - interval '30 days';

  v_ip_hash := private.contact_ip_hash(p_client_ip);

  perform pg_advisory_xact_lock(hashtextextended('contact_message', 0));

  if (select count(*) from private.contact_message_attempts a
      where a.ip_hash = v_ip_hash and a.created_at > now() - c_window) >= c_max_per_ip
    or (select count(*) from private.contact_message_attempts a
        where a.created_at > now() - c_window) >= c_max_total then
    return 'limited';
  end if;

  insert into private.contact_message_attempts (ip_hash)
  values (v_ip_hash)
  returning id into v_attempt_id;

  insert into private.contact_messages (attempt_id, topic, sender_name, sender_email, body)
  values (
    v_attempt_id,
    p_topic,
    nullif(btrim(coalesce(p_sender_name, '')), ''),
    btrim(p_sender_email),
    btrim(p_body)
  )
  returning id into v_message_id;

  insert into private.outbox_events
    (event_type, aggregate_type, aggregate_id, payload, idempotency_key)
  values (
    'email.contact_message',
    'contact_message',
    v_message_id,
    jsonb_build_object('siteContactMessageId', v_message_id),
    'email.contact_message:' || v_message_id
  );

  return 'sent';
end;
$$;

-- ============================================================
-- 03. Le worker envoie, puis efface
-- ============================================================

/*
 * Le message à envoyer, ou `sendable = false` s'il n'existe plus (déjà
 * envoyé, abandonné, effacé) : un message pgmq rejoué s'arrête là.
 */
create or replace function public.worker_claim_contact_message(p_message_id uuid)
returns table (
  sendable boolean,
  topic text,
  sender_name text,
  sender_email text,
  body text,
  attempt integer
)
language plpgsql security definer set search_path = '' as $$
declare
  v_message private.contact_messages%rowtype;
begin
  select * into v_message from private.contact_messages m
  where m.id = p_message_id for update;

  if not found then
    return query select false, null::text, null::text, null::text, null::text, 0;
    return;
  end if;

  update private.contact_messages m
  set send_attempts = m.send_attempts + 1
  where m.id = p_message_id;

  return query select
    true,
    v_message.topic,
    v_message.sender_name,
    v_message.sender_email::text,
    v_message.body,
    v_message.send_attempts + 1;
end;
$$;

create or replace function public.worker_complete_contact_message(p_message_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update private.contact_message_attempts a set status = 'sent'
  from private.contact_messages m
  where m.id = p_message_id and a.id = m.attempt_id;

  delete from private.contact_messages m where m.id = p_message_id;
end;
$$;

/*
 * Un envoi en échec. `p_abandon` : le contenu est effacé et la trace marquée
 * `failed`. Sinon l'erreur est notée pour la relance. Rend le nombre d'envois
 * tentés.
 */
create or replace function public.worker_fail_contact_message(
  p_message_id uuid,
  p_error text,
  p_abandon boolean
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_attempts integer;
begin
  select m.send_attempts into v_attempts from private.contact_messages m
  where m.id = p_message_id;

  if p_abandon then
    update private.contact_message_attempts a set status = 'failed'
    from private.contact_messages m
    where m.id = p_message_id and a.id = m.attempt_id;

    delete from private.contact_messages m where m.id = p_message_id;
  else
    update private.contact_messages m set last_error = left(p_error, 500)
    where m.id = p_message_id;
  end if;

  return coalesce(v_attempts, 0);
end;
$$;

-- ============================================================
-- 04. Droits d'exécution
-- ============================================================

revoke all on function public.submit_contact_message(text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_contact_message(text, text, text, text, text)
  to anon, authenticated;

revoke all on function public.worker_claim_contact_message(uuid) from public, anon, authenticated;
revoke all on function public.worker_complete_contact_message(uuid) from public, anon, authenticated;
revoke all on function public.worker_fail_contact_message(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.worker_claim_contact_message(uuid) to service_role;
grant execute on function public.worker_complete_contact_message(uuid) to service_role;
grant execute on function public.worker_fail_contact_message(uuid, text, boolean) to service_role;

commit;
