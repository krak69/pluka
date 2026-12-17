-- 0170 — Remettre en revue une proposition écartée (SOURCES_EXTRACTION §31).
--
-- « Supprimer la proposition » passe un candidat à `rejected`, « Doublon » à
-- `duplicate`. Rien n'est effacé, mais la revue ne liste que les candidats
-- encore ouverts : une proposition écartée par erreur ne se retrouvait plus.
--
-- 1. `list_discarded_fact_candidates` rend les propositions écartées d'une
--    épreuve, avec leur preuve et le dernier geste qui les a écartées.
-- 2. `reopen_fact_candidate` les remet en revue. Le geste est journalisé
--    (acte `reopen`, audit `fact.reopen`). Il ne publie rien.
--
-- Écarter un candidat clôt le conflit qu'il avait ouvert (0012). Le remettre
-- simplement « à revoir » permettrait donc de remplacer une valeur publiée
-- sans la confirmation de §38/§40. La contradiction est recalculée contre la
-- valeur publiée *aujourd'hui* — elle a pu changer depuis — avec la même
-- comparaison qu'à l'extraction (0165) : si elle diffère, le candidat revient
-- en `conflict` avec un nouveau rapport ouvert.

begin;

alter table private.fact_publication_acts
  drop constraint fact_publication_acts_action_check,
  add constraint fact_publication_acts_action_check check (
    action in ('publish', 'edit_and_publish', 'reject', 'mark_duplicate', 'needs_review',
               'revise', 'retire', 'restore', 'reopen')
  );

-- ============================================================
-- 1. Les propositions écartées
-- ============================================================

create function public.list_discarded_fact_candidates(
  p_race_id uuid,
  p_limit integer default 50
)
returns table (
  candidate_id uuid,
  category public.fact_category,
  fact_key text,
  value_text text,
  value_number numeric,
  unit text,
  value_json jsonb,
  status text,
  origin text,
  discarded_at timestamptz,
  discard_note text,
  excerpt text,
  page_number integer,
  source_title text,
  source_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, c.category, c.fact_key,
    c.value_text, c.value_number, c.unit, c.value_json,
    c.status, c.origin,
    coalesce(a.created_at, c.reviewed_at), a.note,
    e.excerpt, e.page_number,
    src.title, src.url
  from private.fact_candidates c
  join private.extraction_runs r on r.id = c.extraction_run_id
  left join lateral (
    select a2.created_at, a2.note
    from private.fact_publication_acts a2
    where a2.candidate_id = c.id and a2.action in ('reject', 'mark_duplicate')
    order by a2.created_at desc
    limit 1
  ) a on true
  left join lateral (
    select e2.excerpt, e2.page_number
    from private.fact_candidate_evidence e2
    where e2.candidate_id = c.id
    order by e2.is_primary desc, e2.id
    limit 1
  ) e on true
  left join public.source_snapshots snap on snap.id = r.source_snapshot_id
  left join public.sources src on src.id = snap.source_id
  where c.race_id = p_race_id
    -- Même condition d'accès que la revue (0148) : la fonction contourne la RLS.
    and (
      private.user_can_manage_race(p_race_id, 'viewer')
      or private.is_pluka_admin()
    )
    and c.status in ('rejected', 'duplicate')
  order by coalesce(a.created_at, c.reviewed_at) desc nulls last, c.fact_key
  limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;

comment on function public.list_discarded_fact_candidates is
  'Propositions écartées (supprimées ou doublons) d''une épreuve, pour les remettre en revue (0170). Contourne la RLS, donc pose elle-même sa condition d''accès (03_PRIVACY_RLS §8).';

revoke all on function public.list_discarded_fact_candidates(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.list_discarded_fact_candidates(uuid, integer) to authenticated;

-- ============================================================
-- 2. Remettre en revue
-- ============================================================

create function public.reopen_fact_candidate(p_candidate_id uuid, p_note text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_candidate record;
  v_organization_id uuid;
  v_authority text;
  v_actor_role public.organization_member_role;
  v_fact_id uuid;
  v_category public.fact_category;
  v_same boolean;
  v_current_value text;
  v_status text;
begin
  if v_actor is null then
    raise exception 'décision refusée : aucun acte humain identifié (§30)'
      using errcode = 'insufficient_privilege';
  end if;

  select c.* into v_candidate
  from private.fact_candidates c
  where c.id = p_candidate_id
  for update;

  if not found then
    raise exception 'candidat introuvable' using errcode = 'no_data_found';
  end if;

  v_organization_id := private.organization_of_race(v_candidate.race_id);

  -- Les mêmes autorités que pour écarter (0012) : qui peut écarter peut revenir
  -- sur sa décision, personne d'autre.
  if private.user_id_has_org_role(v_actor, v_organization_id, 'editor') then
    v_authority := 'organization_member';
  elsif private.user_id_is_pluka_admin(v_actor) then
    v_authority := 'platform_admin';
  else
    raise exception 'décision refusée : autorité insuffisante sur cette course (§30)'
      using errcode = 'insufficient_privilege';
  end if;

  if v_candidate.status not in ('rejected', 'duplicate') then
    raise exception 'seule une proposition écartée se remet en revue (statut : %)', v_candidate.status
      using errcode = 'object_not_in_prerequisite_state';
  end if;

  select om.role into v_actor_role
  from public.organization_members om
  where om.organization_id = v_organization_id and om.user_id = v_actor;

  -- La valeur publiée aujourd'hui, comparée comme à l'extraction (0165).
  select f.id, f.category,
         (v.value_text is not distinct from v_candidate.value_text
          and v.value_number is not distinct from v_candidate.value_number
          and (f.category <> 'equipment'
               or nullif(v_candidate.value_json->>'requirement', '') is null
               or v.value_json->>'requirement' is not distinct from
                  v_candidate.value_json->>'requirement')),
         v.value_text
  into v_fact_id, v_category, v_same, v_current_value
  from public.race_facts f
  left join public.race_fact_versions v on v.id = f.current_version_id
  where f.race_id = v_candidate.race_id
    and f.fact_key = v_candidate.fact_key;

  v_status := case
    when v_fact_id is not null and coalesce(v_same, false) = false then 'conflict'
    else 'needs_review'
  end;

  update private.fact_candidates
  set status = v_status,
      matched_fact_id = v_fact_id,
      reviewed_by_user_id = v_actor,
      reviewed_at = now()
  where id = p_candidate_id;

  if v_status = 'conflict' then
    insert into private.conflict_reports
      (race_id, fact_key, existing_fact_id, candidate_id, conflict_type, details)
    values (
      v_candidate.race_id,
      v_candidate.fact_key,
      v_fact_id,
      p_candidate_id,
      'published_fact_conflict',
      jsonb_build_object(
        'publishedValue', v_current_value,
        'candidateValue', v_candidate.value_text,
        'origin', v_candidate.origin,
        'reopened', true
      )
    );
  end if;

  insert into private.fact_publication_acts
    (candidate_id, race_id, fact_id, action, actor_user_id, authority, actor_role, note)
  values (
    p_candidate_id, v_candidate.race_id, v_fact_id, 'reopen',
    v_actor, v_authority, v_actor_role, nullif(btrim(p_note), '')
  );

  insert into private.audit_logs
    (actor_user_id, organization_id, action, entity_table, entity_id, after_data)
  values (
    v_actor, v_organization_id, 'fact.reopen', 'fact_candidates', p_candidate_id,
    jsonb_build_object('factKey', v_candidate.fact_key, 'from', v_candidate.status,
                       'status', v_status)
  );

  return v_status;
end;
$$;

comment on function public.reopen_fact_candidate is
  'Remet en revue une proposition écartée par erreur (0170). Recalcule la contradiction avec la valeur publiée du moment : une proposition qui la contredit revient en conflit. Journalisée, ne publie rien.';

revoke all on function public.reopen_fact_candidate(uuid, text) from public, anon, authenticated;
grant execute on function public.reopen_fact_candidate(uuid, text) to authenticated;

commit;
