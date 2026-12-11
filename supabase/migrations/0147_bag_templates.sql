-- 0147 — Modèles de sacs (« Ma bibliothèque › Sacs », 00_PRODUCT_SPEC §20 ;
-- 04_ENTITLEMENTS §48 ; 02_DATA_MODEL §17.1 ; décisions produit du 2026-12-11).
--
-- Un modèle de sac est un nom et une liste de pièces (intitulé, quantité), à
-- reprendre d'un clic dans un sac de course. Il vit dans `library_templates`
-- (0001) avec `template_type = 'bag'`, que 0001 avait prévu : pas de nouvelle
-- table, la RLS du propriétaire (0005) et l'export du compte (`libraryTemplates`)
-- le couvrent déjà. Le droit d'écrire (`library.edit`, PLUKA+) se décide dans le
-- domaine ; le lire est gratuit (`library.read`).
--
-- Ni point de course ni produit Nutrition dans un modèle : un point appartient
-- à une course, et les produits suivent la stratégie Nutrition (NUTRITION_ENGINE
-- §54). La base garde la forme ; le domaine valide le détail (Zod) à la lecture.

alter table public.library_templates
  add constraint library_templates_bag_shape
    check (
      template_type <> 'bag'
      or (payload ? 'version' and jsonb_typeof(payload -> 'items') = 'array')
    );

comment on constraint library_templates_bag_shape on public.library_templates is
  'Un modèle de sac porte la version de son payload (1 en 0147) et la liste de ses pièces.';
