-- PLUKA — ce que coupe le statut « Suspendu » d'une organisation
-- Référence : 03_PRIVACY_RLS §114 ; 05_ROUTES_FLOWS §6 (admin, fiche
-- organisation) ; migrations 0005 (helpers de rôle), 0031 (le statut ne
-- gouvernait que la visibilité publique), 0049 (site hors ligne) ; décisions du
-- 2026-12-08.
--
-- Une organisation suspendue par PLUKA reste lisible par ses membres, mais
-- chacun n'y a plus que les droits d'un lecteur, quel que soit son rôle :
-- aucune modification, publication, import, invitation ni gestion d'équipe.
-- Rien n'est effacé ni retiré : repasser l'organisation en « Active » rend à
-- chacun son rôle.
--
-- Les coureurs ne perdent rien : les informations officielles publiées restent
-- visibles (AGENTS §22) et les accès offerts déjà accordés sont conservés. Ce
-- qui part plus, ce sont les nouveaux envois, faute de rôle pour les créer.
--
-- Toutes les autorisations « éditeur ou plus » passent par les deux helpers de
-- rôle : la règle tient là, une fois. L'équipe PLUKA garde son autorité propre
-- (`platform_admin`), qui ne dépend pas d'une appartenance.

begin;

create function private.organization_is_suspended(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organizations o
    where o.id = p_organization_id and o.status = 'suspended'
  );
$$;

revoke all on function private.organization_is_suspended(uuid) from public, anon, authenticated;

comment on function private.organization_is_suspended(uuid) is
  'Organisation suspendue par PLUKA (0143) : ses membres n''y ont plus que les droits d''un lecteur.';

create or replace function private.user_has_org_role(
  p_organization_id uuid,
  p_min_role public.organization_member_role
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = (select auth.uid())
      and private.org_role_rank(om.role) >= private.org_role_rank(p_min_role)
  )
  -- Suspendue : la lecture reste, rien au-delà (0143).
  and (
    private.org_role_rank(p_min_role) <= private.org_role_rank('viewer')
    or not private.organization_is_suspended(p_organization_id)
  );
$$;

create or replace function private.user_id_has_org_role(
  p_user_id uuid,
  p_organization_id uuid,
  p_min_role public.organization_member_role
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = p_user_id
      and private.org_role_rank(om.role) >= private.org_role_rank(p_min_role)
  )
  and (
    private.org_role_rank(p_min_role) <= private.org_role_rank('viewer')
    or not private.organization_is_suspended(p_organization_id)
  );
$$;

-- La gestion d'équipe a son propre contrôle (propriétaire ou équipe PLUKA).
create or replace function private.can_manage_org_team(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organizations o
    where o.id = p_organization_id and o.deleted_at is null
  ) and (
    private.is_pluka_admin() or (
      not private.organization_is_suspended(p_organization_id)
      and exists (
        select 1 from public.organization_members om
        where om.organization_id = p_organization_id
          and om.user_id = (select auth.uid())
          and om.role = 'owner'
      )
    )
  );
$$;

commit;
