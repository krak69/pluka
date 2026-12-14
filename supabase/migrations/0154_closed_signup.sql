-- PLUKA V1 — Inscription fermée pendant la bêta privée
-- File target: supabase/migrations/0154_closed_signup.sql
-- Référence : docs/05_ROUTES_FLOWS.md §12.9 · 04_ENTITLEMENTS §14 · migrations 0033, 0036, 0069, 0073
--
-- DÉCISION PRODUIT DU 2026-12-14
--
-- L'app n'est pas ouverte au public avant janvier 2027. Un compte ne se crée
-- que pour une adresse attendue :
--
-- - une adresse réservée pour la bêta par un admin PLUKA (0073) ;
-- - une adresse qui a une invitation en cours : participant importé par une
--   organisation (0069), équipe d'une organisation (0033), équipe PLUKA (0036).
--   Ces invitations exigent déjà que le compte porte l'adresse invitée.
--
-- Les comptes existants ne sont pas concernés : la règle ne joue qu'à la
-- création d'un compte.
--
-- POURQUOI UN HOOK
--
-- Fermer l'inscription dans l'app ne suffit pas : la clé publiable permet
-- d'appeler l'API d'authentification directement. Le hook « before user
-- created » de Supabase Auth refuse la création côté serveur, quel que soit
-- le chemin. Il est déclaré dans supabase/config.toml ; à l'ouverture publique,
-- on le désactive, sans migration.

begin;

create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- Comparé en minuscules, explicitement : avec un search_path vide, l'opérateur
  -- `=` de citext n'est pas trouvé et la comparaison serait sensible à la casse.
  v_email text := lower(nullif(btrim(event -> 'user' ->> 'email'), ''));
begin
  if v_email is not null and (
    exists (
      select 1 from private.beta_access_reservations r
      where lower(r.email::text) = v_email and r.ends_at > now()
    )
    or exists (
      select 1 from public.participant_invitations i
      where lower(i.email::text) = v_email
        and i.status in ('pending', 'sent', 'opened')
        and (i.expires_at is null or i.expires_at > now())
    )
    or exists (
      select 1 from public.organization_invitations i
      where lower(i.email::text) = v_email
        and i.status in ('pending', 'sent')
        and i.expires_at > now()
    )
    or exists (
      select 1 from public.staff_invitations i
      where lower(i.email::text) = v_email
        and i.status in ('pending', 'sent')
        and i.expires_at > now()
    )
  ) then
    return '{}'::jsonb;
  end if;

  -- Le message est lu par l'app pour afficher l'écran « bêta privée ».
  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'pluka_private_beta')
  );
end;
$$;

comment on function public.hook_before_user_created(jsonb) is
  'Hook Supabase Auth : pendant la bêta privée, un compte ne se crée que pour une adresse réservée ou invitée (0154).';

revoke all on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;

commit;
