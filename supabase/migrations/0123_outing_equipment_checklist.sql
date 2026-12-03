-- PLUKA — Matériel d'une sortie : la checklist
-- Références : 00_PRODUCT_SPEC §19.3 bis (décisions du 2026-12-03) · §19.5 ·
-- 02_DATA_MODEL §14.3 · 04_ENTITLEMENTS §57 · migrations 0001, 0005, 0091, 0092
--
-- `outing_equipment` (0001) existe, sous la RLS du propriétaire de la sortie
-- (0005). Elle devient la checklist de la sortie, comme le matériel personnel
-- d'une course (0091) : un intitulé libre, coché « prêt » (`packed`) ou non
-- (`planned`). Le droit d'écrire (`outing.edit`) se décide dans le domaine.
--
-- 1. Un intitulé fait 1 à 120 caractères, et une sortie ne porte pas deux fois
--    la même pièce, à la casse et aux espaces près.
-- 2. `add_outing_equipment(sortie, intitulés)` ajoute plusieurs pièces d'un
--    coup — depuis « Mon matériel » ou depuis la course liée — en ignorant
--    celles déjà présentes : un double envoi n'ajoute rien de plus. Invoker :
--    la RLS du propriétaire s'applique à chaque ligne.

-- ============================================================
-- 1. Contraintes
-- ============================================================

alter table public.outing_equipment
  add constraint outing_equipment_label_length check (
    custom_label is null or char_length(btrim(custom_label)) between 1 and 120
  );

create unique index ux_outing_equipment_label
  on public.outing_equipment(outing_id, lower(btrim(custom_label)))
  where custom_label is not null;

comment on table public.outing_equipment is
  'Checklist matérielle d''une sortie (0123) : un intitulé libre par pièce, unique par sortie à la casse près ; packed = prête.';

-- ============================================================
-- 2. Ajouter plusieurs pièces
-- ============================================================

create or replace function public.add_outing_equipment(p_outing_id uuid, p_labels text[])
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_added integer;
begin
  if not exists (select 1 from public.outings o where o.id = p_outing_id) then
    raise exception 'sortie introuvable' using errcode = '42501';
  end if;

  insert into public.outing_equipment (outing_id, custom_label, status)
  select p_outing_id, labels.label, 'planned'
  from (
    select distinct on (lower(btrim(raw))) btrim(raw) as label, ord
    from unnest(p_labels) with ordinality as input(raw, ord)
    where raw is not null and char_length(btrim(raw)) between 1 and 120
    order by lower(btrim(raw)), ord
  ) labels
  order by labels.ord
  on conflict do nothing;

  get diagnostics v_added = row_count;
  return v_added;
end;
$$;

comment on function public.add_outing_equipment(uuid, text[]) is
  'Ajoute des pièces à la checklist d''une sortie du coureur, décochées, en ignorant celles déjà présentes ; rend le nombre ajouté (0123).';

revoke all on function public.add_outing_equipment(uuid, text[]) from public, anon;
grant execute on function public.add_outing_equipment(uuid, text[]) to authenticated;
