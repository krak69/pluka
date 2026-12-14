-- PLUKA V1 — Exporter la liste des participants d'une édition
-- File target: supabase/migrations/0157_participant_export.sql
-- Référence : 03_PRIVACY_RLS §28, §88, §91, §92 · migrations 0060, 0069, 0075, 0084, 0086
--
-- DÉCISION PRODUIT DU 2026-12-14
--
-- L'organisation récupère sa liste en CSV : ce qu'elle a transmis (nom,
-- adresse, épreuve, dossard, vague, date d'inscription) et où en est chaque
-- participant avec PLUKA. Rien de la préparation des coureurs (AGENTS §19).
--
-- Les adresses ne sont lues que par l'owner, l'admin et l'équipe PLUKA (§28) :
-- l'export leur est réservé. Il est complet (pas de limite de lignes), n'est
-- jamais stocké (le fichier naît dans la réponse, `no-store`), et chaque export
-- est inscrit au journal, sans adresse (§91, §92).

begin;

create or replace function public.org_export_edition_participants(p_edition_id uuid)
returns table (
  last_name text,
  first_name text,
  email text,
  race_name text,
  bib text,
  wave text,
  registered_on text,
  registration_origin text,
  pluka_status text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.assert_can_import_participants(p_edition_id);

  return query
  select
    pr.last_name_snapshot,
    pr.first_name_snapshot,
    pr.invite_email::text,
    r.name,
    pr.bib_number,
    coalesce(w.name, pr.declared_wave_name),
    reg ->> 'day',
    reg ->> 'origin',
    case
      when pr.user_id is not null then 'sur_pluka'
      when exists (
        select 1 from private.participant_contact_optouts o
        where o.organization_id = e.organization_id and o.email = pr.invite_email
      ) then 'refus_contact'
      when pr.invite_email is null then 'sans_adresse'
      when i.id is null then 'a_inviter'
      when i.last_send_error is not null then 'envoi_en_echec'
      when i.status = 'expired' or i.expires_at <= now() then 'invitation_expiree'
      when i.status in ('pending', 'sent') then 'invite'
      else 'a_inviter'
    end
  from public.participant_races pr
  join public.races r on r.id = pr.race_id
  join public.editions ed on ed.id = r.edition_id
  join public.events e on e.id = ed.event_id
  left join public.race_start_waves w on w.id = pr.start_wave_id
  cross join lateral (
    select private.registration_reference(pr.registered_on, pr.created_at, r.timezone) as reg
  ) registration
  -- La dernière invitation, quelle qu'elle soit : elle dit où en est le contact.
  left join lateral (
    select i.id, i.status, i.expires_at, i.last_send_error
    from public.participant_invitations i
    where i.participant_race_id = pr.id and i.status <> 'revoked'
    order by i.created_at desc
    limit 1
  ) i on true
  where r.edition_id = p_edition_id and pr.status <> 'archived'
  order by lower(r.name), lower(coalesce(pr.last_name_snapshot, '')),
    lower(coalesce(pr.first_name_snapshot, ''));

  get diagnostics v_count = row_count;

  -- Une ligne par export, jamais d'adresse (§92).
  perform private.record_audit(
    'edition_participants.export',
    'editions',
    p_edition_id,
    jsonb_build_object('count', v_count)
  );
end;
$$;

revoke all on function public.org_export_edition_participants(uuid) from public, anon;
grant execute on function public.org_export_edition_participants(uuid) to authenticated;

commit;
