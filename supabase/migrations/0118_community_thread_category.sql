-- PLUKA — La modération corrige la catégorie d'un sujet
-- File target: supabase/migrations/0118_community_thread_category.sql
-- Référence : 03_PRIVACY_RLS §55 ; 05_ROUTES_FLOWS §6.5 ; migrations 0114,
-- 0116 ; décision du 2026-12-02.
--
-- POURQUOI
--
-- L'auteur choisit la catégorie de son sujet, « Autre » par défaut ; un sujet
-- mal classé échappe à qui filtre par catégorie. Décision du 2026-12-02 : la
-- modération de l'édition (owner, admin de l'organisation, admin PLUKA) peut
-- la corriger. Aucune écriture directe n'existe sur la table (0114) : le
-- geste passe par une fonction, comme masquer ou rétablir.
--
-- CE QUE CETTE MIGRATION FAIT
--
-- `set_community_thread_category(sujet, catégorie)` : vérifie que l'appelant
-- modère l'édition du sujet (le même verrou que 0116), refuse un sujet
-- supprimé par son auteur (`55000`), ne fait rien si la catégorie ne change
-- pas, et journalise l'ancienne et la nouvelle catégorie.

begin;

create or replace function public.set_community_thread_category(
  p_thread_id uuid,
  p_category public.community_category
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  v_from public.community_category;
begin
  if p_category is null then
    raise exception 'INVALID_CATEGORY' using errcode = '22023';
  end if;

  -- Un sujet seulement : une réponse n'a pas de catégorie.
  select * into v from private.lock_community_target(p_thread_id, null, 'set_community_thread_category');

  if v.status = 'deleted' then
    raise exception 'THREAD_DELETED' using errcode = '55000';
  end if;

  select t.category into v_from from public.community_threads t where t.id = v.target_id;
  if v_from = p_category then
    return;
  end if;

  update public.community_threads t set category = p_category where t.id = v.target_id;

  perform private.record_audit(
    'community.recategorize',
    'community_threads',
    v.target_id,
    jsonb_build_object('editionId', v.edition_id, 'categoryFrom', v_from, 'categoryTo', p_category)
  );
end;
$$;

comment on function public.set_community_thread_category(uuid, public.community_category) is
  'La moderation de l''edition corrige la categorie d''un sujet (owner / admin de l''organisation, admin PLUKA). Journalise.';

revoke all on function public.set_community_thread_category(uuid, public.community_category)
  from public, anon;
grant execute on function public.set_community_thread_category(uuid, public.community_category)
  to authenticated;

commit;
