-- ============================================================
-- 0162 — Listes de l'admin : type de fiche, auteur du journal
-- ============================================================
--
-- 01. Banque Nutrition : filtrer par type.
-- La Banque compte plusieurs centaines de fiches ; la recherche plein texte
-- trouve une marque, pas « tous les gels ». `admin_list_nutrition_products`
-- gagne un dernier paramètre, `p_category`, nul par défaut : les appels
-- existants (statut, limite, recherche, décalage) gardent leur sens.
--
-- Même garde (`assert_pluka_admin`, lecture ouverte au support par
-- `staff_read_actions`), même tri stable, mêmes bornes de page que 0160.
--
-- 02. Journal : le nom de l'auteur. Le journal ne montrait que son adresse ;
-- `admin_list_audit` rend aussi `actor_name`, prénom et nom de l'auteur, nul
-- s'il n'en a pas. Les auteurs sont l'équipe PLUKA ou des membres
-- d'organisation, déjà lus par adresse : aucune donnée nouvelle n'est exposée.
-- La colonne s'ajoute en dernier, les lectures existantes ne bougent pas.

drop function if exists public.admin_list_nutrition_products(public.nutrition_product_status, integer, text, integer);

create function public.admin_list_nutrition_products(
  p_status public.nutrition_product_status default null,
  p_limit integer default 200,
  p_query text default null,
  p_offset integer default 0,
  p_category public.nutrition_product_category default null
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
    and (p_category is null or p.category = p_category)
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

comment on function public.admin_list_nutrition_products(public.nutrition_product_status, integer, text, integer, public.nutrition_product_category) is
  'Banque Nutrition, administration PLUKA : une page de fiches (500 au plus), triée par marque puis nom, filtrable par type.';

revoke all on function public.admin_list_nutrition_products(public.nutrition_product_status, integer, text, integer, public.nutrition_product_category) from public, anon;
grant execute on function public.admin_list_nutrition_products(public.nutrition_product_status, integer, text, integer, public.nutrition_product_category) to authenticated;

-- ============================================================
-- 02. Journal
-- ============================================================

drop function if exists public.admin_list_audit(integer, integer, text[]);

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
  created_at timestamptz,
  actor_name text
)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_pluka_admin('admin_list_audit');

  return query select
    a.id, a.action, a.entity_table, a.entity_id, a.after_data,
    actor.email::text, o.name, a.request_id, a.created_at,
    nullif(trim(concat_ws(' ', actor.first_name, actor.last_name)), '')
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
  'Journal d''audit, équipe PLUKA : une page de lignes, la plus récente d''abord, filtrable par famille d''action (préfixe avant le point), avec le nom de l''auteur.';

revoke all on function public.admin_list_audit(integer, integer, text[]) from public, anon;
grant execute on function public.admin_list_audit(integer, integer, text[]) to authenticated;
