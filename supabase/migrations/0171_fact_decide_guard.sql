-- 0171 — Une proposition écartée ne se redécide que par la remise en revue.
--
-- `decide_fact_candidate` (0012) refusait seulement un candidat déjà publié.
-- Un candidat supprimé ou marqué doublon pouvait donc être renvoyé « à revoir »
-- directement : son rejet ayant clos le conflit ouvert face à la valeur
-- publiée, il se serait ensuite publié sans la confirmation du remplacement
-- (§38, §40). Le domaine le refusait déjà ; la base le refuse désormais aussi.
-- Le chemin prévu est `reopen_fact_candidate` (0170), qui recalcule la
-- contradiction.
--
-- Seule la garde d'état change. `create or replace` garde les droits.

begin;

create or replace function private.decide_fact_candidate(
  p_candidate_id uuid,
  p_actor_user_id uuid,
  p_action text,
  p_note text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_candidate record;
  v_organization_id uuid;
  v_authority text;
  v_actor_role public.organization_member_role;
  v_status text;
begin
  v_actor := (select auth.uid());

  if v_actor is null or p_actor_user_id is distinct from v_actor then
    raise exception 'décision refusée : aucun acte humain identifié (§30)'
      using errcode = 'insufficient_privilege';
  end if;

  if p_action not in ('reject', 'mark_duplicate', 'needs_review') then
    raise exception 'action de revue inconnue : %', p_action using errcode = 'invalid_parameter_value';
  end if;

  select c.* into v_candidate from private.fact_candidates c where c.id = p_candidate_id for update;

  if not found then
    raise exception 'candidat introuvable' using errcode = 'no_data_found';
  end if;

  if v_candidate.status = 'accepted' then
    -- Un candidat publié ne se rejette pas après coup : c'est la version
    -- publiée qu'il faudrait remplacer, par une nouvelle version (§35, §37).
    raise exception 'candidat déjà publié : le retrait passe par une nouvelle version (§37)'
      using errcode = 'object_not_in_prerequisite_state';
  end if;

  -- 0171 : une proposition écartée ne se redécide pas ici. La renvoyer « à
  -- revoir » contournerait le conflit que son rejet a clos (§38, §40) ; elle
  -- revient par `reopen_fact_candidate` (0170), qui le recalcule.
  if v_candidate.status not in ('detected', 'needs_review', 'conflict') then
    raise exception 'candidat déjà tranché (%) : remettre en revue passe par reopen_fact_candidate',
      v_candidate.status
      using errcode = 'object_not_in_prerequisite_state';
  end if;

  v_organization_id := private.organization_of_race(v_candidate.race_id);

  select om.role into v_actor_role
  from public.organization_members om
  where om.organization_id = v_organization_id and om.user_id = v_actor;

  if private.user_id_has_org_role(v_actor, v_organization_id, 'editor') then
    v_authority := 'organization_member';
  elsif private.user_id_is_pluka_admin(v_actor) then
    v_authority := 'platform_admin';
  else
    raise exception 'décision refusée : autorité insuffisante sur cette course (§30)'
      using errcode = 'insufficient_privilege';
  end if;

  v_status := case p_action
    when 'reject' then 'rejected'
    when 'mark_duplicate' then 'duplicate'
    else 'needs_review'
  end;

  update private.fact_candidates
  set status = v_status,
      reviewed_by_user_id = v_actor,
      reviewed_at = now(),
      notes = coalesce(p_note, notes)
  where id = p_candidate_id;

  -- Écarter un candidat clôt le conflit qu'il avait ouvert, sans rien publier :
  -- §40 laisse la valeur existante en place.
  if p_action in ('reject', 'mark_duplicate') then
    update private.conflict_reports
    set status = 'dismissed',
        resolved_by_user_id = v_actor,
        resolved_at = now(),
        resolution_note = p_note
    where candidate_id = p_candidate_id and status = 'open';
  end if;

  insert into private.fact_publication_acts
    (candidate_id, race_id, fact_id, action, actor_user_id, authority, actor_role, note)
  values (
    p_candidate_id, v_candidate.race_id, v_candidate.matched_fact_id, p_action,
    v_actor, v_authority, v_actor_role, p_note
  );

  insert into private.audit_logs
    (actor_user_id, organization_id, action, entity_table, entity_id, after_data)
  values (
    v_actor, v_organization_id, 'fact.' || p_action, 'fact_candidates', p_candidate_id,
    jsonb_build_object('factKey', v_candidate.fact_key, 'status', v_status)
  );

  return v_status;
end;
$$;

commit;
