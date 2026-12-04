-- 0128 — Stratégies réutilisables (« Mes stratégies », 04_ENTITLEMENTS §49,
-- NUTRITION_ENGINE §71 ; décisions produit du 2026-12-04).
--
-- Une stratégie gardée est une copie des réglages portables d'une Nutrition de
-- course, dans `library_templates` (0001) avec `template_type =
-- 'nutrition_strategy'`. Pas de nouvelle table : la RLS du propriétaire (0005)
-- suffit, et le droit de garder ou d'appliquer (`strategy.reuse`, PLUKA+) se
-- décide dans le domaine, comme `library.edit` (0122). La base garde la forme :
-- un nom lisible, un payload objet, et pour une stratégie Nutrition sa version
-- de schéma (le domaine la valide avec Zod à la lecture, 02 §17.1).

alter table public.library_templates
  add constraint library_templates_name_length
    check (char_length(btrim(name)) between 1 and 80),
  add constraint library_templates_payload_object
    check (jsonb_typeof(payload) = 'object'),
  add constraint library_templates_strategy_version
    check (template_type <> 'nutrition_strategy' or payload ? 'version');

comment on constraint library_templates_strategy_version on public.library_templates is
  'Une stratégie Nutrition porte la version de son schéma de payload (1 en 0128), lue par le domaine.';
