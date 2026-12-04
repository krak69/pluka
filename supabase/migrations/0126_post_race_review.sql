-- PLUKA — Le bilan après-course
-- Référence : 00_PRODUCT_SPEC §23 (décisions du 2026-12-04) · 02_DATA_MODEL §9.3, §19.2
-- · 04_ENTITLEMENTS §47 · 03_PRIVACY_RLS §57 · ACCEPTANCE AC-POST-01, AC-POST-02, AC-POST-04
--
-- Le coureur clôt sa course : un statut de fin, son temps, puis — avec Race
-- Pass ou PLUKA+ (`postrace.edit_advanced`) — son ressenti, la justesse de son
-- Plan, sa Nutrition, son Assistance, son matériel, ce qu'il referait, ce
-- qu'il changerait et une note privée.
--
-- Le statut du bilan devient celui de la participation (§9.3 : « `status` est
-- écrit […] après la course (`finished`, `dns`, `dnf`) ») : finisher →
-- finished, abandon et hors délai → dnf, non-partant → dns. Le bilan garde
-- « hors délai ». Le coureur ne peut pas écrire `participant_races` (0005) :
-- la fonction écrit les deux ensemble, une fois la propriété vérifiée.
-- Corriger le bilan corrige le statut ; rien n'est supprimé (AC-POST-04).
--
-- Le droit premium est décidé par le domaine, pas ici (AGENTS §6 : la base ne
-- décide aucun droit). Sans lui, `p_include_advanced` est faux et la fonction
-- ne touche que le statut et le temps : un Race Pass terminé garde ce qu'il a
-- écrit (04_ENTITLEMENTS §54).
--
-- La RLS de 0005 reste : le bilan n'est lu que par son coureur ; aucune
-- organisation n'y a accès, propriétaire compris. La publication
-- communautaire viendra séparément (03_PRIVACY_RLS §57).

-- Les textes libres restent des notes, pas des documents.
alter table public.post_race_reviews
  add constraint post_race_reviews_equipment_feedback_length_check
    check (char_length(equipment_feedback) <= 2000),
  add constraint post_race_reviews_repeat_same_text_length_check
    check (char_length(repeat_same_text) <= 2000),
  add constraint post_race_reviews_change_text_length_check
    check (char_length(change_text) <= 2000),
  add constraint post_race_reviews_private_note_length_check
    check (char_length(private_note) <= 4000),
  -- Un non-partant n'a pas de temps.
  add constraint post_race_reviews_dns_without_duration_check
    check (result_status <> 'dns' or actual_duration_seconds is null);

comment on column public.post_race_reviews.result_status is
  'Statut de fin déclaré par le coureur. Hors délai (cutoff) devient dnf sur la participation (0126).';
comment on column public.post_race_reviews.actual_duration_seconds is
  'Temps réel saisi par le coureur. PLUKA ne lit aucun résultat officiel ; nul pour un non-partant.';
comment on column public.post_race_reviews.private_note is
  'Note privée : jamais publiée, jamais lue par une organisation (AC-POST-02).';

/*
 * Enregistrer, ou corriger, le bilan d'une course dont le jour de départ est
 * venu, dans le fuseau de la course. Rend l'identifiant du bilan.
 */
create or replace function public.save_post_race_review(
  p_participant_race_id uuid,
  p_result_status public.result_status,
  p_include_advanced boolean,
  p_actual_duration_seconds integer default null,
  p_overall_feeling public.overall_feeling default null,
  p_plan_accuracy public.plan_accuracy default null,
  p_nutrition_feedback public.nutrition_feedback default null,
  p_assistance_feedback public.feedback_rating default null,
  p_equipment_feedback text default null,
  p_repeat_same_text text default null,
  p_change_text text default null,
  p_private_note text default null
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_participation public.participant_races%rowtype;
  v_race public.races%rowtype;
  v_duration integer := case when p_result_status = 'dns' then null else p_actual_duration_seconds end;
  v_review uuid;
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  select * into v_participation
  from public.participant_races pr
  where pr.id = p_participant_race_id and pr.user_id = v_user
  for update;

  if not found or v_participation.status = 'archived' then
    raise exception 'participation introuvable' using errcode = '42501';
  end if;

  select * into v_race from public.races r where r.id = v_participation.race_id;

  if (v_race.start_datetime at time zone v_race.timezone)::date
       > (now() at time zone v_race.timezone)::date then
    raise exception 'TOO_EARLY' using errcode = '55000';
  end if;

  if p_include_advanced then
    insert into public.post_race_reviews as r (
      participant_race_id, result_status, actual_duration_seconds,
      overall_feeling, plan_accuracy, nutrition_feedback, assistance_feedback,
      equipment_feedback, repeat_same_text, change_text, private_note
    ) values (
      p_participant_race_id, p_result_status, v_duration,
      p_overall_feeling, p_plan_accuracy, p_nutrition_feedback, p_assistance_feedback,
      p_equipment_feedback, p_repeat_same_text, p_change_text, p_private_note
    )
    on conflict (participant_race_id) do update set
      result_status = excluded.result_status,
      actual_duration_seconds = excluded.actual_duration_seconds,
      overall_feeling = excluded.overall_feeling,
      plan_accuracy = excluded.plan_accuracy,
      nutrition_feedback = excluded.nutrition_feedback,
      assistance_feedback = excluded.assistance_feedback,
      equipment_feedback = excluded.equipment_feedback,
      repeat_same_text = excluded.repeat_same_text,
      change_text = excluded.change_text,
      private_note = excluded.private_note
    returning r.id into v_review;
  else
    insert into public.post_race_reviews as r (
      participant_race_id, result_status, actual_duration_seconds
    ) values (p_participant_race_id, p_result_status, v_duration)
    on conflict (participant_race_id) do update set
      result_status = excluded.result_status,
      actual_duration_seconds = excluded.actual_duration_seconds
    returning r.id into v_review;
  end if;

  update public.participant_races pr
  set status = case p_result_status
    when 'finisher' then 'finished'::public.participant_race_status
    when 'dns' then 'dns'::public.participant_race_status
    else 'dnf'::public.participant_race_status
  end
  where pr.id = p_participant_race_id;

  return v_review;
end;
$$;

comment on function public.save_post_race_review is
  'Bilan après-course et statut de la participation, écrits ensemble (0126). Le droit premium est décidé par le domaine : sans lui, seuls le statut et le temps changent.';

revoke all on function public.save_post_race_review(
  uuid, public.result_status, boolean, integer, public.overall_feeling, public.plan_accuracy,
  public.nutrition_feedback, public.feedback_rating, text, text, text, text
) from public, anon;
grant execute on function public.save_post_race_review(
  uuid, public.result_status, boolean, integer, public.overall_feeling, public.plan_accuracy,
  public.nutrition_feedback, public.feedback_rating, text, text, text, text
) to authenticated;

-- Les écritures passent par la fonction : une écriture directe pourrait poser
-- les réponses premium sans le droit, ou un statut sans la participation. La
-- lecture et la suppression par le coureur restent (0005).
drop policy post_race_reviews__insert__owner on public.post_race_reviews;
drop policy post_race_reviews__update__owner on public.post_race_reviews;
