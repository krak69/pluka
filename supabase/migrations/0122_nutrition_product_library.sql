-- PLUKA — « Mes produits nutrition » dans la bibliothèque
-- Références : 00_PRODUCT_SPEC §20 (décision du 2026-12-03) · 04_ENTITLEMENTS §48 ·
-- NUTRITION_ENGINE §27, §58 · migrations 0104 (sélection), 0106 (prises
-- modifiées), 0121 (Nutrition d'une sortie)
--
-- La banque existe déjà : `user_nutrition_products`, que la Nutrition d'une
-- course ou d'une sortie remplit. La bibliothèque la montre, dit où sert chaque
-- produit et permet de le retirer. Le droit de modifier la banque depuis la
-- bibliothèque (PLUKA+, `library.edit`) se décide dans le domaine ; ces
-- fonctions ne vérifient que la propriété.
--
-- 1. `my_nutrition_product_usage()` : les stratégies activées qui utilisent
--    chacun de ses produits — la plus récente de chaque participation (celle
--    que lit la Nutrition d'une course) et celle de chaque sortie. Invoker :
--    la RLS s'applique en plus du filtre sur auth.uid().
--
-- 2. `remove_my_nutrition_product(id)` : retire un produit en une transaction.
--    Il sort de la sélection de toutes ses stratégies, sans quoi leur prochain
--    enregistrement serait refusé (« produit introuvable », 0104, 0121). Une
--    pièce de sac qui le citait devient du texte libre à son nom (la contrainte
--    de `bag_items` refuserait un produit nul). Une prise modifiée garde son
--    libellé (`on delete set null`, 0001) : elle ne peut plus que revenir à
--    PLUKA (NUTRITION_ENGINE §58).

-- ============================================================
-- 1. Où sert chaque produit
-- ============================================================

create or replace function public.my_nutrition_product_usage()
returns table (user_product_id uuid, kind text, target_id uuid, label text)
language sql
stable
security invoker
set search_path = ''
as $$
  with latest as (
    select distinct on (rp.participant_race_id)
      rp.participant_race_id, n.enabled, n.selected_user_product_ids
    from public.nutrition_plans n
    join public.race_plans rp on rp.id = n.race_plan_id
    join public.participant_races pr on pr.id = rp.participant_race_id
    where pr.user_id = auth.uid()
    order by rp.participant_race_id, n.generated_at desc
  )
  select used.id, 'race', l.participant_race_id, r.name
  from latest l
  join public.participant_races pr on pr.id = l.participant_race_id
  join public.races r on r.id = pr.race_id
  cross join lateral unnest(l.selected_user_product_ids) as used(id)
  where l.enabled
  union all
  select used.id, 'outing', o.id, o.name
  from public.nutrition_plans n
  join public.outings o on o.id = n.outing_id
  cross join lateral unnest(n.selected_user_product_ids) as used(id)
  where o.user_id = auth.uid()
    and n.enabled
  order by 2, 4;
$$;

comment on function public.my_nutrition_product_usage() is
  'Les stratégies Nutrition activées du coureur qui utilisent chacun de ses produits (00 §20, 0122).';

revoke all on function public.my_nutrition_product_usage() from public, anon;
grant execute on function public.my_nutrition_product_usage() to authenticated;

-- ============================================================
-- 2. Retirer un produit
-- ============================================================

create or replace function public.remove_my_nutrition_product(p_user_product_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_label text;
begin
  select left(coalesce(nullif(concat_ws(' ', coalesce(p.brand, u.custom_brand),
                                        coalesce(p.name || coalesce(' ' || p.variant, ''),
                                                 u.custom_name)), ''),
                       'Produit'), 120)
    into v_label
  from public.user_nutrition_products u
  left join public.nutrition_products p on p.id = u.nutrition_product_id
  where u.id = p_user_product_id
    and u.user_id = v_user
  for update of u;

  if not found then
    raise exception 'produit introuvable' using errcode = '42501';
  end if;

  -- Toutes ses stratégies : chaque version du Plan de ses courses, et ses sorties.
  update public.nutrition_plans n
     set selected_user_product_ids = array_remove(n.selected_user_product_ids, p_user_product_id)
   where p_user_product_id = any (n.selected_user_product_ids)
     and (
       exists (
         select 1
         from public.race_plans rp
         join public.participant_races pr on pr.id = rp.participant_race_id
         where rp.id = n.race_plan_id
           and pr.user_id = v_user
       )
       or exists (
         select 1 from public.outings o where o.id = n.outing_id and o.user_id = v_user
       )
     );

  update public.bag_items b
     set item_type = 'free_text',
         label = v_label,
         user_nutrition_product_id = null
   where b.user_nutrition_product_id = p_user_product_id;

  delete from public.user_nutrition_products where id = p_user_product_id;
end;
$$;

comment on function public.remove_my_nutrition_product(uuid) is
  'Retire un produit de « Mes produits nutrition » et de toutes les stratégies du coureur (00 §20, 0122).';

revoke all on function public.remove_my_nutrition_product(uuid) from public, anon;
grant execute on function public.remove_my_nutrition_product(uuid) to authenticated;
