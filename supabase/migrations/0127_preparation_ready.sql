-- PLUKA — « Je suis prêt » : le coureur déclare sa préparation terminée
-- Référence : 00_PRODUCT_SPEC §11 (décisions du 2026-12-04) · 02_DATA_MODEL §9.3
--
-- Ma saison montre l'état de préparation d'une course à venir. Il se lit
-- ainsi : « Prête » si le coureur l'a déclaré, sinon « En préparation » s'il a
-- un Plan, sinon « À préparer ». Seule la déclaration s'écrit, ici : PLUKA ne
-- décide pas à sa place qu'il est prêt.
--
-- Le coureur ne peut pas écrire `participant_races` (0005) ; la fonction
-- vérifie la propriété et n'agit que sur une participation encore active.
-- « Pas encore » remet `to_prepare` : l'état « En préparation » se lit du Plan.

create or replace function public.set_preparation_ready(
  p_participant_race_id uuid,
  p_ready boolean
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  update public.participant_races pr
  set preparation_state = case when p_ready then 'ready' else 'to_prepare' end::public.preparation_state
  where pr.id = p_participant_race_id
    and pr.user_id = v_user
    and pr.status = 'active';

  if not found then
    raise exception 'participation introuvable' using errcode = '42501';
  end if;
end;
$$;

comment on function public.set_preparation_ready(uuid, boolean) is
  'Le coureur se déclare prêt pour une course active, ou revient sur sa déclaration (0127).';

revoke all on function public.set_preparation_ready(uuid, boolean) from public, anon;
grant execute on function public.set_preparation_ready(uuid, boolean) to authenticated;
