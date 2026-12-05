/*
 * 0130 — Après-course : « Qu'est-ce qui t'a le plus aidé ? » et « Et PLUKA ? ».
 *
 * 00_PRODUCT_SPEC §23 ; 03_PRIVACY_RLS §56 ; prototype, `postHelps`,
 * `postPluka`, `postPlukaAreas` ; décisions du 2026-12-05.
 *
 * - « Le plus aidé » : plusieurs choix facultatifs, posés à tout coureur dans
 *   son bilan, Free compris. Écrit par `save_post_race_review`.
 * - « Et PLUKA ? » : une carte à part, après le bilan. PLUKA t'a-t-il aidé
 *   (trois réponses), ce qu'on pourrait améliorer en priorité (plusieurs
 *   choix), un texte libre. Jamais publié, jamais lu par l'organisation ;
 *   renvoyable pour corriger. La note de 1 à 5 de 0001, jamais écrite, est
 *   remplacée.
 * - L'équipe PLUKA lit ces réponses sans identité : course, édition et date,
 *   jamais le compte (`admin_runner_feedback`).
 */

begin;

create type public.pluka_help_level as enum ('a_lot', 'a_little', 'not_really');

-- La note de 0001 n'a jamais été écrite ; on refuse de perdre une réponse si
-- une base en avait une.
do $$
begin
  if exists (select 1 from public.post_race_reviews where pluka_helpfulness is not null) then
    raise exception 'pluka_helpfulness contient des réponses : migration à revoir';
  end if;
end;
$$;

alter table public.post_race_reviews
  drop column pluka_helpfulness,
  add column helped_most text[] not null default '{}',
  add column pluka_help public.pluka_help_level,
  add column pluka_improve_areas text[] not null default '{}',
  add column pluka_feedback_at timestamptz,
  add constraint post_race_reviews_helped_most_check check (
    helped_most <@ array['plan', 'equipment', 'nutrition', 'assistance', 'course_info', 'community']
  ),
  add constraint post_race_reviews_pluka_improve_areas_check check (
    pluka_improve_areas <@ array[
      'plan', 'nutrition', 'assistance', 'preparation', 'course_info', 'community', 'mobile'
    ]
  ),
  add constraint post_race_reviews_pluka_feedback_length check (
    pluka_feedback is null or char_length(pluka_feedback) <= 2000
  ),
  -- Une réponse envoyée porte sa date ; sans date, aucune réponse.
  add constraint post_race_reviews_pluka_feedback_sent check (
    pluka_feedback_at is not null
    or (pluka_help is null and pluka_improve_areas = '{}' and pluka_feedback is null)
  );

comment on column public.post_race_reviews.helped_most is
  'Ce qui a le plus aidé le coureur, plusieurs choix (0130). Lu par l''équipe PLUKA sans identité.';
comment on column public.post_race_reviews.pluka_help is
  'Et PLUKA ? — PLUKA a-t-il aidé à préparer la course (0130). Jamais publié, jamais lu par l''organisation.';
comment on column public.post_race_reviews.pluka_improve_areas is
  'Et PLUKA ? — ce qu''on pourrait améliorer en priorité (0130).';
comment on column public.post_race_reviews.pluka_feedback_at is
  'Dernier envoi de « Et PLUKA ? » (0130).';

/*
 * `save_post_race_review` reçoit « le plus aidé ». Nul : inchangé. La
 * question est posée à tous : elle s'écrit avec ou sans le bilan complet.
 */
drop function public.save_post_race_review(
  uuid, public.result_status, boolean, integer, public.overall_feeling, public.plan_accuracy,
  public.nutrition_feedback, public.feedback_rating, text, text, text, text
);

create function public.save_post_race_review(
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
  p_private_note text default null,
  p_helped_most text[] default null
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_participation public.participant_races%rowtype;
  v_race public.races%rowtype;
  v_duration integer := case when p_result_status = 'dns' then null else p_actual_duration_seconds end;
  v_helped text[] := (select coalesce(array_agg(distinct h order by h), '{}') from unnest(p_helped_most) h);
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
      equipment_feedback, repeat_same_text, change_text, private_note, helped_most
    ) values (
      p_participant_race_id, p_result_status, v_duration,
      p_overall_feeling, p_plan_accuracy, p_nutrition_feedback, p_assistance_feedback,
      p_equipment_feedback, p_repeat_same_text, p_change_text, p_private_note,
      coalesce(v_helped, '{}')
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
      private_note = excluded.private_note,
      helped_most = case when p_helped_most is null then r.helped_most else excluded.helped_most end
    returning r.id into v_review;
  else
    insert into public.post_race_reviews as r (
      participant_race_id, result_status, actual_duration_seconds, helped_most
    ) values (p_participant_race_id, p_result_status, v_duration, coalesce(v_helped, '{}'))
    on conflict (participant_race_id) do update set
      result_status = excluded.result_status,
      actual_duration_seconds = excluded.actual_duration_seconds,
      helped_most = case when p_helped_most is null then r.helped_most else excluded.helped_most end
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
  'Bilan après-course et statut de la participation, écrits ensemble (0126). Le droit premium est décidé par le domaine : sans lui, seuls le statut, le temps et « le plus aidé » (0130) changent.';

revoke all on function public.save_post_race_review(
  uuid, public.result_status, boolean, integer, public.overall_feeling, public.plan_accuracy,
  public.nutrition_feedback, public.feedback_rating, text, text, text, text, text[]
) from public, anon;
grant execute on function public.save_post_race_review(
  uuid, public.result_status, boolean, integer, public.overall_feeling, public.plan_accuracy,
  public.nutrition_feedback, public.feedback_rating, text, text, text, text, text[]
) to authenticated;

/*
 * « Et PLUKA ? » — après le bilan, à tout coureur. Renvoyer remplace la
 * réponse précédente. Il faut au moins une réponse.
 */
create function public.send_pluka_feedback(
  p_participant_race_id uuid,
  p_help public.pluka_help_level default null,
  p_areas text[] default null,
  p_text text default null
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_areas text[] := (select coalesce(array_agg(distinct a order by a), '{}') from unnest(p_areas) a);
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  if p_help is null and coalesce(v_areas, '{}') = '{}' and v_text is null then
    raise exception 'EMPTY_FEEDBACK' using errcode = '22023';
  end if;

  update public.post_race_reviews rv
  set pluka_help = p_help,
      pluka_improve_areas = coalesce(v_areas, '{}'),
      pluka_feedback = v_text,
      pluka_feedback_at = now()
  from public.participant_races pr
  where rv.participant_race_id = p_participant_race_id
    and pr.id = rv.participant_race_id
    and pr.user_id = v_user
    and pr.status <> 'archived';

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
end;
$$;

comment on function public.send_pluka_feedback is
  'Et PLUKA ? — le retour du coureur à l''équipe PLUKA, après son bilan (0130). Jamais publié, jamais lu par l''organisation.';

revoke all on function public.send_pluka_feedback(uuid, public.pluka_help_level, text[], text)
  from public, anon;
grant execute on function public.send_pluka_feedback(uuid, public.pluka_help_level, text[], text)
  to authenticated;

/*
 * Ce que l'équipe PLUKA lit : une ligne par bilan qui a répondu, sans compte
 * ni nom — l'événement, la course, l'édition et la date de la course. La date
 * d'envoi est ramenée au jour.
 */
create function public.admin_runner_feedback()
returns table (
  event_name text,
  race_name text,
  edition_year smallint,
  race_day date,
  helped_most text[],
  pluka_help public.pluka_help_level,
  improve_areas text[],
  feedback_text text,
  sent_on date
)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_pluka_admin('admin_runner_feedback');

  return query
  select
    ev.name::text,
    r.name::text,
    e.year::smallint,
    (r.start_datetime at time zone r.timezone)::date,
    rv.helped_most,
    rv.pluka_help,
    rv.pluka_improve_areas,
    rv.pluka_feedback,
    (rv.pluka_feedback_at at time zone 'Europe/Paris')::date
  from public.post_race_reviews rv
  join public.participant_races pr on pr.id = rv.participant_race_id
  join public.races r on r.id = pr.race_id
  join public.editions e on e.id = r.edition_id
  join public.events ev on ev.id = e.event_id
  where rv.helped_most <> '{}' or rv.pluka_feedback_at is not null
  order by r.start_datetime desc, rv.pluka_feedback_at desc nulls last;
end;
$$;

comment on function public.admin_runner_feedback is
  'Retours coureurs pour l''équipe PLUKA (0130) : « le plus aidé » et « Et PLUKA ? », sans identité. Réservé à un pluka_admin.';

revoke all on function public.admin_runner_feedback() from public, anon;
grant execute on function public.admin_runner_feedback() to authenticated;

commit;
