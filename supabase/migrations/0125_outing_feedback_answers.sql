-- PLUKA — Le retour d'une sortie test
-- Référence : 00_PRODUCT_SPEC §19.5 (décisions du 2026-12-03) · 02_DATA_MODEL §14.4
-- · NUTRITION_ENGINE §70 · 03_PRIVACY_RLS §39 · ACCEPTANCE AC-OUT-08
--
-- « Comment ça s'est passé ? » : quatre réponses courtes et ce que le coureur
-- changerait (la colonne `notes`, déjà là). Les questions de 0001 — ressenti
-- global, Nutrition adaptée / à ajuster / pas suivie — ne sont pas celles que
-- le produit pose ; elles restent, inutilisées, sans être réécrites.
--
-- Les ajustements à la course se calculent à la lecture, à partir du retour
-- et des écarts entre la stratégie de la sortie et celle de la course : rien
-- n'est appliqué sans « Appliquer à {course} ». `race_changes_applied_at` dit
-- seulement qu'ils l'ont été, pour ne pas les reproposer.
--
-- La RLS de 0005 reste : seul le coureur de la sortie lit et écrit son retour ;
-- l'organisation n'y a jamais accès. L'export de compte (0121) prend la ligne
-- entière : les colonnes ajoutées y figurent sans autre changement.

alter table public.outing_feedback
  add column strategy_ease text
    constraint outing_feedback_strategy_ease_check check (strategy_ease in ('easy', 'hard')),
  add column ate_enough text
    constraint outing_feedback_ate_enough_check
      check (ate_enough in ('yes', 'not_enough', 'too_much')),
  add column drank_enough text
    constraint outing_feedback_drank_enough_check check (drank_enough in ('yes', 'not_enough')),
  add column digestion text
    constraint outing_feedback_digestion_check check (digestion in ('good', 'difficult')),
  add column race_changes_applied_at timestamptz,
  add constraint outing_feedback_notes_length_check
    check (notes is null or char_length(notes) <= 1000);

comment on column public.outing_feedback.strategy_ease is
  'Ta stratégie était-elle facile à suivre ? easy | hard (00 §19.5).';
comment on column public.outing_feedback.ate_enough is
  'As-tu assez mangé ? yes | not_enough | too_much.';
comment on column public.outing_feedback.drank_enough is
  'As-tu assez bu ? yes | not_enough.';
comment on column public.outing_feedback.digestion is
  'Et la digestion ? good | difficult.';
comment on column public.outing_feedback.race_changes_applied_at is
  'Quand le coureur a appliqué des ajustements à sa course depuis ce retour ; jamais automatiquement.';
