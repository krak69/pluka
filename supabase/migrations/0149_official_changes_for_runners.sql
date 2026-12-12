-- 0149 — Le coureur voit qu'une information officielle de sa course a changé
-- (00_PRODUCT_SPEC §10, §17.4, §35 ; SOURCES_EXTRACTION §44 et §46 ;
-- 02_DATA_MODEL §12.2 ; 03_PRIVACY_RLS §35).
--
-- L'analyse d'impact (0014) écrit déjà `participant_change_impacts`, et l'e-mail
-- part (0015). Mais l'application n'en montrait rien : §35 veut pourtant que
-- « l'impact reste visible dans l'application, qui est le canal ne dépendant
-- d'aucun fournisseur ».
--
-- 1. `list_official_changes` : les changements qui concernent une
--    participation, avec la valeur d'avant et celle d'après. Avant/après se
--    lisent ici parce qu'une version remplacée n'est plus lisible par la RLS
--    des faits publiés. Rien que de l'information de course, et la propriété de
--    la participation est revérifiée.
-- 2. `acknowledge_official_changes` : « J'ai pris connaissance ». Le coureur
--    referme lui-même, comme une alerte de départ (0082) ; `seen` alimente les
--    agrégats de consultation de §35, jamais une liste nominative.
-- 3. La réclamation d'e-mail rend la participation et la catégorie du fait :
--    le lien « Revoir la course » menait à /courses/<id de l'épreuve>, une page
--    introuvable, et l'élément concerné s'affichait par sa clé (« course/distance »).

begin;

-- ============================================================
-- 1. Lire ses changements officiels
-- ============================================================

create function public.list_official_changes(
  p_participant_race_id uuid,
  p_limit integer default 20
)
returns table (
  change_event_id uuid,
  published_at timestamptz,
  change_kind text,
  severity public.change_severity,
  category public.fact_category,
  previous_text text,
  previous_number numeric,
  previous_unit text,
  previous_json jsonb,
  new_text text,
  new_number numeric,
  new_unit text,
  new_json jsonb,
  modules text[],
  seen boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- Une participation qui n'est pas la sienne est introuvable (03 §120).
  if not private.user_owns_participant_race(p_participant_race_id) then
    raise exception 'participation introuvable' using errcode = 'P0002';
  end if;

  return query
  select
    ce.id,
    ce.published_at,
    ce.change_kind,
    ce.severity,
    f.category,
    pv.value_text, pv.value_number, pv.unit, pv.value_json,
    nv.value_text, nv.value_number, nv.unit, nv.value_json,
    array_agg(distinct i.impacted_module order by i.impacted_module),
    bool_and(i.status <> 'pending')
  from public.participant_change_impacts i
  join public.race_change_events ce on ce.id = i.change_event_id
  join public.race_facts f on f.id = ce.fact_id
  left join public.race_fact_versions pv on pv.id = ce.from_version_id
  left join public.race_fact_versions nv on nv.id = ce.to_version_id
  where i.participant_race_id = p_participant_race_id
  group by ce.id, f.category, pv.id, nv.id
  order by ce.published_at desc, ce.id
  limit greatest(1, least(coalesce(p_limit, 20), 100));
end;
$$;

comment on function public.list_official_changes(uuid, integer) is
  'Les changements officiels qui concernent une participation du coureur, avant et après (0149). Propriété revérifiée ; aucune donnée de préparation.';

-- ============================================================
-- 2. « J'ai pris connaissance »
-- ============================================================

create function public.acknowledge_official_changes(p_participant_race_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not private.user_owns_participant_race(p_participant_race_id) then
    raise exception 'participation introuvable' using errcode = 'P0002';
  end if;

  update public.participant_change_impacts
  set status = 'seen', seen_at = now()
  where participant_race_id = p_participant_race_id and status = 'pending';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.acknowledge_official_changes(uuid) is
  'Le coureur a pris connaissance des changements officiels de sa course (0149) : pending → seen.';

revoke all on function public.list_official_changes(uuid, integer) from public, anon;
grant execute on function public.list_official_changes(uuid, integer) to authenticated;
revoke all on function public.acknowledge_official_changes(uuid) from public, anon;
grant execute on function public.acknowledge_official_changes(uuid) to authenticated;

-- ============================================================
-- 3. La réclamation d'e-mail : participation et catégorie
-- ============================================================
-- Fonction de 0067, à deux colonnes près. Le type de retour change : la
-- surface du worker (0015) est supprimée puis recréée avec elle.

drop function public.worker_claim_notification(uuid);
drop function private.claim_notification_delivery(uuid);

create function private.claim_notification_delivery(p_delivery_id uuid)
returns table (
  delivery_id uuid,
  already_sent boolean,
  attempts integer,
  max_attempts integer,
  idempotency_key text,
  recipient_email text,
  recipient_first_name text,
  locale text,
  event_name text,
  race_name text,
  race_id uuid,
  change_title text,
  severity public.change_severity,
  modules text[],
  -- 0149 : le lien de l'e-mail mène à la participation, et l'élément changé se
  -- dit par sa catégorie (« Parcours »), jamais par sa clé technique.
  participant_race_id uuid,
  change_category public.fact_category
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery record;
begin
  select d.* into v_delivery
  from private.notification_deliveries d
  where d.id = p_delivery_id
  for update;

  if not found then
    raise exception 'livraison introuvable' using errcode = 'no_data_found';
  end if;

  if v_delivery.status = 'sent' then
    return query select v_delivery.id, true, v_delivery.attempts, v_delivery.max_attempts,
      v_delivery.idempotency_key, null::text, null::text, null::text, null::text, null::text,
      null::uuid, null::text, null::public.change_severity, null::text[],
      null::uuid, null::public.fact_category;
    return;
  end if;

  -- Les colonnes de sortie de `returns table` sont aussi des variables
  -- PL/pgSQL : `attempts` désignerait à la fois la colonne et la variable.
  -- L'alias lève l'ambiguïté.
  update private.notification_deliveries d
  set status = 'sending', attempts = d.attempts + 1
  where d.id = p_delivery_id;

  return query
  select
    v_delivery.id,
    false,
    v_delivery.attempts + 1,
    v_delivery.max_attempts,
    v_delivery.idempotency_key,
    u.email::text,
    u.first_name,
    u.locale::text,
    e.name,
    r.name,
    r.id,
    ce.title,
    ce.severity,
    array(
      select i.impacted_module
      from public.participant_change_impacts i
      where i.change_event_id = v_delivery.change_event_id
        and i.participant_race_id = v_delivery.participant_race_id
      order by i.impacted_module
    ),
    pr.id,
    f.category
  from public.participant_races pr
  join public.users u on u.id = pr.user_id
  join public.races r on r.id = pr.race_id
  join public.editions ed on ed.id = r.edition_id
  join public.events e on e.id = ed.event_id
  left join public.race_change_events ce on ce.id = v_delivery.change_event_id
  left join public.race_facts f on f.id = ce.fact_id
  where pr.id = v_delivery.participant_race_id;
end;
$$;

revoke all on function private.claim_notification_delivery(uuid) from public, anon, authenticated;

create function public.worker_claim_notification(p_delivery_id uuid)
returns table (
  delivery_id uuid,
  already_sent boolean,
  attempts integer,
  max_attempts integer,
  idempotency_key text,
  recipient_email text,
  recipient_first_name text,
  locale text,
  event_name text,
  race_name text,
  race_id uuid,
  change_title text,
  severity public.change_severity,
  modules text[],
  participant_race_id uuid,
  change_category public.fact_category
)
language sql
security definer
set search_path = ''
as $$
  select * from private.claim_notification_delivery(p_delivery_id);
$$;

revoke all on function public.worker_claim_notification(uuid) from public, anon, authenticated;
grant execute on function public.worker_claim_notification(uuid) to service_role;

commit;
