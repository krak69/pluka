-- PLUKA V1 — La grille commerciale du 2026-12-16 dans le catalogue
-- File target: supabase/migrations/0175_commercial_grid.sql
-- Référence : docs/GRILLE_COMMERCIALE_2026-12-16.md §1, §3 · docs/00_PRODUCT_SPEC.md §6
--             docs/04_ENTITLEMENTS.md §3 · migrations 0088, 0090
--
-- POURQUOI
--
-- La grille a été officialisée le 2026-12-22 :
--
--   - Race Pass à 9,90 € TTC, prix unique : l'early bird disparaît. Le produit
--     `race_pass_early` est désactivé, pas supprimé : des achats passés peuvent
--     le citer (purchases.product_key). L'achat ne choisit plus que `race_pass`,
--     et la fenêtre du tarif inscrit (private.race_pass_early_ends_before) n'a
--     plus d'usage ;
--   - Pass Saison (clé `plus`) à 34,90 € par an ou 6,90 € par mois, mêmes droits.
--     `plus_monthly` entre au catalogue ; rien ne le vend encore
--     (05_ROUTES_FLOWS §12.8), l'écran d'offre en lit seulement le prix ;
--   - le Pass Édition n'est pas un produit du catalogue : c'est une couverture
--     activée dans l'admin (grille §1).
--
-- Les noms changent à l'affichage seulement : les clés et les kinds restent.
-- `get_race_pass_offer` garde sa forme ; sa colonne `early_amount_minor` est
-- désormais toujours nulle, le produit étant inactif.
-- Le canal d'achat (`app`, `organizer_link`) reste enregistré : il mesure,
-- sans commission ni effet sur le prix (00_PRODUCT_SPEC §6.5).

begin;

-- ============================================================
-- 1. Les prix
-- ============================================================

update public.billing_products set amount_minor = 990, label = 'Race Pass'
where product_key = 'race_pass';

update public.billing_products set active = false, label = 'Race Pass — tarif inscrit (retiré)'
where product_key = 'race_pass_early';

update public.billing_products set amount_minor = 3490, label = 'Pass Saison annuel'
where product_key = 'plus_annual';

insert into public.billing_products (product_key, kind, label, amount_minor)
values ('plus_monthly', 'plus', 'Pass Saison mensuel', 690)
on conflict (product_key) do update
  set kind = excluded.kind, label = excluded.label, amount_minor = excluded.amount_minor;

-- ============================================================
-- 2. L'achat d'un Race Pass : un seul prix
-- ============================================================

create or replace function public.start_race_pass_purchase(p_participant_race_id uuid, p_provider text)
returns table (purchase_id uuid, product_key text, amount_minor integer, currency text, reused boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_participation public.participant_races%rowtype;
  v_product public.billing_products%rowtype;
  v_existing public.purchases%rowtype;
  v_code public.organization_referral_codes%rowtype;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'connexion requise' using errcode = '42501';
  end if;

  select * into v_participation from public.participant_races pr
  where pr.id = p_participant_race_id and pr.user_id = v_user
  for update;

  if not found then
    raise exception 'participation introuvable' using errcode = 'P0002';
  end if;

  -- Grille §3 : rien à vendre sur une course déjà couverte (DUPLICATE_PURCHASE).
  if private.race_pass_coverage(p_participant_race_id) is not null then
    raise exception 'course déjà couverte (%)', private.race_pass_coverage(p_participant_race_id)
      using errcode = '23505';
  end if;

  -- Un second clic reprend l'achat en cours, au prix décidé la première fois.
  select * into v_existing from public.purchases pu
  where pu.participant_race_id = p_participant_race_id and pu.status = 'pending';

  if found then
    return query select v_existing.id, v_existing.product_key, v_existing.amount_minor,
      v_existing.currency::text, true;
    return;
  end if;

  -- Prix unique (grille §1) : le montant vient du catalogue, jamais du client.
  select * into v_product from public.billing_products p
  where p.active and p.product_key = 'race_pass';

  if not found then
    raise exception 'produit indisponible' using errcode = '55000';
  end if;

  -- Le lien organisateur mesure le canal ; il ne change ni le prix ni le droit.
  if v_participation.referral_code_id is not null then
    select * into v_code from public.organization_referral_codes c
    where c.id = v_participation.referral_code_id;
  end if;

  insert into public.purchases
    (user_id, product_key, participant_race_id, provider, status, amount_minor, currency,
     channel, organization_id, referral_code_id)
  values
    (v_user, v_product.product_key, p_participant_race_id, left(p_provider, 40), 'pending',
     v_product.amount_minor, v_product.currency,
     case when v_code.id is null then 'app' else 'organizer_link' end,
     v_code.organization_id, v_code.id)
  returning id into v_id;

  return query select v_id, v_product.product_key, v_product.amount_minor,
    v_product.currency::text, false;
end;
$$;

drop function private.race_pass_early_ends_before(uuid);

-- ============================================================
-- 3. L'offre Pass Saison : les deux rythmes
-- ============================================================

drop function public.get_plus_offer();

create function public.get_plus_offer()
returns table (
  amount_minor integer,
  monthly_amount_minor integer,
  currency text,
  active boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  return query
  select
    (select p.amount_minor from public.billing_products p
     where p.product_key = 'plus_annual' and p.active),
    (select p.amount_minor from public.billing_products p
     where p.product_key = 'plus_monthly' and p.active),
    (select p.currency::text from public.billing_products p
     where p.product_key = 'plus_annual'),
    exists (
      select 1 from public.entitlements e
      where e.user_id = (select auth.uid()) and e.status = 'active'
        and e.kind = 'plus' and (e.ends_at is null or e.ends_at > now()));
end;
$$;

comment on function public.get_plus_offer() is
  'L''offre Pass Saison du coureur de la session : prix annuel et mensuel du catalogue (nuls si le produit est inactif) et Pass Saison déjà actif. Lecture seule (0090, 0175).';

revoke all on function public.get_plus_offer() from public, anon;
grant execute on function public.get_plus_offer() to authenticated;

commit;
