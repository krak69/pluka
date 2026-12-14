-- PLUKA V1 — Retour bêta depuis l'app
-- File target: supabase/migrations/0155_app_feedback.sql
-- Référence : migration 0153 (même file d'envoi) · 05_ROUTES_FLOWS §12.9
--
-- DÉCISION PRODUIT DU 2026-12-14
--
-- Pendant la bêta, un bouton toujours visible dans l'app (fermable) permet de
-- signaler un problème ou de proposer une idée. Le message part à
-- hello@pluka.run par le circuit du formulaire de contact (0153) : mis en file,
-- envoyé par le worker, puis effacé. Rien n'est gardé dans PLUKA.
--
-- Seul un compte connecté écrit : l'adresse d'expéditeur est celle du compte,
-- jamais une saisie. Limite : 10 retours par heure et par compte.

begin;

alter table private.contact_messages drop constraint contact_messages_topic_check;
alter table private.contact_messages add constraint contact_messages_topic_check check (topic in (
  'question', 'app_issue', 'race_info', 'organizer_space',
  'personal_data', 'report', 'press', 'other', 'app_feedback'
));

/*
 * Rend `sent` ou `limited`. `p_kind` : `bug`, `idea` ou `other`. `p_page` : le
 * chemin de l'écran d'où part le retour, pour le retrouver.
 */
create or replace function public.submit_app_feedback(
  p_kind text,
  p_body text,
  p_page text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_window constant interval := interval '1 hour';
  c_max_per_user constant integer := 10;
  v_user uuid := (select auth.uid());
  v_email text;
  v_name text;
  v_hash text;
  v_attempt_id bigint;
  v_message_id uuid;
  v_kind_label text;
  v_page text := nullif(left(btrim(coalesce(p_page, '')), 300), '');
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  v_kind_label := case p_kind
    when 'bug' then 'Problème'
    when 'idea' then 'Idée'
    when 'other' then 'Autre'
  end;
  if v_kind_label is null then
    raise exception 'type de retour inconnu' using errcode = '22023';
  end if;

  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 4000 then
    raise exception 'message vide ou trop long' using errcode = '22023';
  end if;

  select u.email::text, nullif(btrim(coalesce(u.first_name, '')), '')
  into v_email, v_name
  from public.users u where u.id = v_user;

  if v_email is null then
    raise exception 'compte sans adresse' using errcode = '42501';
  end if;

  delete from private.contact_messages m where m.created_at < now() - interval '7 days';
  delete from private.contact_message_attempts a where a.created_at < now() - interval '30 days';

  -- Même trace que le formulaire de contact, sur une empreinte du compte.
  v_hash := private.contact_ip_hash('user:' || v_user::text);

  perform pg_advisory_xact_lock(hashtextextended('app_feedback:' || v_user::text, 0));

  if (select count(*) from private.contact_message_attempts a
      where a.ip_hash = v_hash and a.created_at > now() - c_window) >= c_max_per_user then
    return 'limited';
  end if;

  insert into private.contact_message_attempts (ip_hash)
  values (v_hash)
  returning id into v_attempt_id;

  insert into private.contact_messages (attempt_id, topic, sender_name, sender_email, body)
  values (
    v_attempt_id,
    'app_feedback',
    left(v_name, 120),
    v_email,
    'Type : ' || v_kind_label
      || case when v_page is null then '' else E'\nÉcran : ' || v_page end
      || E'\n\n' || btrim(p_body)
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

revoke all on function public.submit_app_feedback(text, text, text) from public, anon, authenticated;
grant execute on function public.submit_app_feedback(text, text, text) to authenticated;

commit;
