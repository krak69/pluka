-- PLUKA V1 — Pagination de la Banque Nutrition et du journal dans l'admin
-- File target: supabase/migrations/0160_admin_list_pagination.sql
-- Référence : migrations 0028 (journal), 0035 (lectures Support), 0039 (Banque Nutrition)
--
-- Deux listes de la console n'avaient qu'une limite :
--
-- * la Banque Nutrition plafonnait à 500 fiches. Avec 509 fiches validées, les
--   dernières dans l'ordre alphabétique n'apparaissaient jamais, sans rien
--   pour le signaler ;
-- * le journal rendait 200 lignes d'un bloc, sans moyen de remonter plus loin
--   ni de ne voir qu'une famille d'actions.
--
-- Les deux fonctions gagnent un décalage (`p_offset`). Le journal gagne un
-- filtre par famille : le préfixe du code d'action avant le point
-- (`fact`, `nutrition_product`, `user`…). Les appels existants restent valides :
-- les nouveaux paramètres sont en dernier, avec une valeur par défaut.
--
-- Rien ne change dans qui lit : même garde `assert_pluka_admin`, même liste
-- Support (`admin_list_audit` y figure déjà). Le journal reste non journalisé
-- à la lecture (0028).

begin;

-- ============================================================
-- 01. Banque Nutrition
-- ============================================================

drop function if exists public.admin_list_nutrition_products(public.nutrition_product_status, integer, text);

create function public.admin_list_nutrition_products(
  p_status public.nutrition_product_status default null,
  p_limit integer default 200,
  p_query text default null,
  p_offset integer default 0
)
returns table (
  product_id uuid,
  brand text,
  name text,
  variant text,
  category public.nutrition_product_category,
  status public.nutrition_product_status,
  serving_quantity numeric,
  serving_unit text,
  carbs_g numeric,
  sodium_mg integer,
  caffeine_mg integer,
  hydration_ml integer,
  calories_kcal integer,
  tags text[],
  image_url text,
  purchase_url text,
  purchase_is_affiliate boolean,
  source_url text,
  in_use boolean,
  verified_at timestamptz,
  updated_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
declare
  v_query text := nullif(trim(coalesce(p_query, '')), '');
begin
  perform private.assert_pluka_admin('admin_list_nutrition_products');

  return query select
    p.id, p.brand, p.name, p.variant, p.category, p.status,
    p.serving_quantity, p.serving_unit,
    p.carbs_g, p.sodium_mg, p.caffeine_mg, p.hydration_ml, p.calories_kcal,
    p.tags, p.image_url, p.purchase_url, p.purchase_is_affiliate, p.source_url,
    exists (select 1 from public.user_nutrition_products u where u.nutrition_product_id = p.id)
      or exists (select 1 from public.race_aid_station_items a where a.nutrition_product_id = p.id),
    p.verified_at, p.updated_at
  from public.nutrition_products p
  where (p_status is null or p.status = p_status)
    and (
      v_query is null
      or p.name ilike '%' || v_query || '%'
      or p.brand ilike '%' || v_query || '%'
      or p.variant ilike '%' || v_query || '%'
      or p.category::text ilike '%' || v_query || '%'
    )
  -- L'identifiant départage deux fiches de même marque, nom et variante :
  -- sans lui, une fiche pourrait passer d'une page à l'autre entre deux lectures.
  order by p.brand nulls last, p.name, p.variant nulls first, p.id
  limit greatest(1, least(coalesce(p_limit, 200), 500))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;

comment on function public.admin_list_nutrition_products(public.nutrition_product_status, integer, text, integer) is
  'Banque Nutrition, administration PLUKA : une page de fiches (500 au plus), triée par marque puis nom.';

revoke all on function public.admin_list_nutrition_products(public.nutrition_product_status, integer, text, integer) from public, anon;
grant execute on function public.admin_list_nutrition_products(public.nutrition_product_status, integer, text, integer) to authenticated;

-- ============================================================
-- 02. Journal
-- ============================================================

drop function if exists public.admin_list_audit(integer);

create function public.admin_list_audit(
  p_limit integer default 200,
  p_offset integer default 0,
  p_families text[] default null
)
returns table (
  entry_id bigint,
  action text,
  entity_table text,
  entity_id uuid,
  after_data jsonb,
  actor_email text,
  organization_name text,
  request_id text,
  created_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_pluka_admin('admin_list_audit');

  return query select
    a.id, a.action, a.entity_table, a.entity_id, a.after_data,
    actor.email::text, o.name, a.request_id, a.created_at
  from private.audit_logs a
  left join public.users actor on actor.id = a.actor_user_id
  left join public.organizations o on o.id = a.organization_id
  where p_families is null
     or cardinality(p_families) = 0
     or split_part(a.action, '.', 1) = any (p_families)
  order by a.id desc
  limit greatest(1, least(coalesce(p_limit, 200), 1000))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;

comment on function public.admin_list_audit(integer, integer, text[]) is
  'Journal d''audit, équipe PLUKA : une page de lignes, la plus récente d''abord, filtrable par famille d''action (préfixe avant le point).';

revoke all on function public.admin_list_audit(integer, integer, text[]) from public, anon;
grant execute on function public.admin_list_audit(integer, integer, text[]) to authenticated;

commit;
