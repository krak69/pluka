-- PLUKA V1 — Le canal B est retiré
-- File target: supabase/migrations/0176_partner_sales_retired.sql
-- Référence : docs/GRILLE_COMMERCIALE_2026-12-16.md §1, §3 · docs/00_PRODUCT_SPEC.md §6.5
--             migration 0086
--
-- POURQUOI
--
-- La grille du 2026-12-16, officialisée le 2026-12-22, supprime l'option vendue
-- par l'organisation dans son formulaire d'inscription (canal B) et son prix de
-- cession. Une organisation finance la préparation de ses coureurs par le Pass
-- Édition ; un coureur achète lui-même son Race Pass.
--
-- Le canal ne pouvait s'ouvrir que par `admin_set_edition_partner_sales`, et tout
-- ce que 0086 fait ensuite (vente importée, Race Pass accordé à l'activation)
-- dépend de `editions.partner_sales_enabled`. Le fermer partout, l'empêcher de
-- se rouvrir et retirer la fonction suffit à l'éteindre.
--
-- Rien n'est supprimé : les lignes de vente déjà importées et les Race Pass
-- `partner_sale` déjà accordés restent, car un droit payé ne se retire pas. La
-- table, la colonne et la source d'entitlement restent donc, pour l'historique.

begin;

update public.editions set partner_sales_enabled = false where partner_sales_enabled;

alter table public.editions
  add constraint editions_partner_sales_retired check (not partner_sales_enabled);

comment on column public.editions.partner_sales_enabled is
  'Canal B (0086), retiré par 0176 : toujours faux. Gardée pour l''historique des ventes déjà importées.';

drop function public.admin_set_edition_partner_sales(uuid, boolean);

commit;
