-- PLUKA V1 — Un changement officiel publié après le départ ne prévient plus
-- File target: supabase/migrations/0151_no_change_alert_after_start.sql
-- Référence : 00_PRODUCT_SPEC §17.4, §35 · SOURCES_EXTRACTION §44, §46 ·
--             migrations 0014, 0081 (dernière définition de l'analyse), 0149
--
-- DÉCISION PRODUIT DU 2026-12-12
--
-- Corriger après coup l'information d'une course déjà courue (la distance des
-- 2 Clochers 2026, publiée à 27 km par erreur) créait une alerte « Consulter
-- une modification officielle » pour chacun de ses 38 inscrits, sur une
-- course terminée. Clément a tranché : un changement publié à partir de
-- l'heure de départ officielle de l'épreuve ne prévient plus les coureurs,
-- ni dans l'app ni par e-mail. L'information, elle, reste corrigée et
-- versionnée pour tout le monde.
--
-- 01. L'analyse d'impact s'arrête quand le changement suit le départ.
-- 02. Les alertes déjà créées dans ce cas, encore non consultées et sans
--     e-mail, sont retirées : elles décrivent ce que la règle n'aurait pas
--     produit. Celles qu'un coureur a déjà lues restent dans son historique.

begin;

-- ============================================================
-- 01. Analyse d'impact (même fonction que 0081, plus la garde)
-- ============================================================

create or replace function private.analyze_change_impact(p_change_event_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_event record;
  v_category public.fact_category;
  v_modules text[];
  v_module text;
  v_dependent_plans boolean;
  v_created integer := 0;
  v_inserted integer;
  v_participant record;
  v_delivery_id uuid;
  v_wave_id uuid;
begin
  select ce.id, ce.race_id, ce.from_version_id, ce.to_version_id, ce.fact_id, ce.created_at
  into v_event
  from public.race_change_events ce
  where ce.id = p_change_event_id;

  if not found then
    raise exception 'événement de changement introuvable' using errcode = 'no_data_found';
  end if;

  -- 0151 : une course déjà partie ne prévient plus personne. L'information
  -- reste corrigée et versionnée ; seuls l'alerte et l'e-mail sont épargnés.
  if exists (
    select 1 from public.races r
    where r.id = v_event.race_id and r.start_datetime <= v_event.created_at
  ) then
    return 0;
  end if;

  select f.category into v_category
  from public.race_facts f
  where f.id = v_event.fact_id;

  v_modules := private.impacted_modules(v_category);

  -- 0081 : l'heure d'une vague ne déplace que le départ de ses coureurs, sauf
  -- ceux qui ont un départ personnel (PLAN_ENGINE §5.2).
  select w.id into v_wave_id from public.race_start_waves w where w.fact_id = v_event.fact_id;

  if array_length(v_modules, 1) is null then
    -- Rien à signaler : ce n'est pas un échec, c'est une analyse dont la
    -- conclusion est « personne n'est concerné ».
    return 0;
  end if;

  select exists (
    select 1
    from public.plan_version_dependencies d
    where d.race_fact_version_id = v_event.from_version_id
  ) into v_dependent_plans;

  foreach v_module in array v_modules
  loop
    insert into public.participant_change_impacts
      (change_event_id, participant_race_id, impacted_module)
    select v_event.id, pr.id, v_module
    from public.participant_races pr
    where pr.race_id = v_event.race_id
      and pr.status = 'active'
      and (v_wave_id is null
           or (pr.start_wave_id = v_wave_id and pr.personal_start_datetime is null))
      and case v_module
        when 'plan' then
          case
            when v_dependent_plans then exists (
              select 1
              from public.race_plans rp
              join public.plan_version_dependencies d on d.race_plan_id = rp.id
              where rp.participant_race_id = pr.id
                and rp.status = 'active'
                and d.race_fact_version_id = v_event.from_version_id
            )
            else exists (
              select 1 from public.race_plans rp
              where rp.participant_race_id = pr.id and rp.status = 'active'
            )
          end
        when 'nutrition' then exists (
          select 1
          from public.nutrition_plans np
          join public.race_plans rp on rp.id = np.race_plan_id
          where rp.participant_race_id = pr.id and rp.status = 'active' and np.enabled
        )
        when 'assistance' then exists (
          select 1 from public.race_assistants ra
          where ra.participant_race_id = pr.id and ra.status = 'active'
        )
        when 'conditions' then exists (
          select 1 from public.race_plans rp
          where rp.participant_race_id = pr.id and rp.status = 'active'
        )
        else true
      end
    on conflict (change_event_id, participant_race_id, impacted_module) do nothing;

    get diagnostics v_inserted = row_count;
    v_created := v_created + v_inserted;
  end loop;

  -- ---------------------------------------------------------
  -- §46 — le coureur est informé, s'il le veut bien
  -- ---------------------------------------------------------
  -- Une livraison par coureur concerné, pas par impact. Trois conditions, et
  -- chacune ferme un cas distinct :
  --
  --   `user_id is not null` — un invité jamais activé n'a pas d'adresse ;
  --   `notifications_enabled` — le coureur a choisi le silence ;
  --   `left join` + `coalesce` — la ligne de réglages est facultative, et son
  --   absence vaut « activé », conformément au défaut de la colonne.
  --
  -- L'impact, lui, a déjà été écrit : couper la notification ne coupe pas
  -- l'information.
  for v_participant in
    select distinct i.participant_race_id
    from public.participant_change_impacts i
    join public.participant_races pr on pr.id = i.participant_race_id
    left join public.participant_race_settings s on s.participant_race_id = pr.id
    where i.change_event_id = v_event.id
      and pr.user_id is not null
      and coalesce(s.notifications_enabled, true)
  loop
    insert into private.notification_deliveries
      (kind, participant_race_id, change_event_id, idempotency_key)
    values (
      'race_change_impact',
      v_participant.participant_race_id,
      v_event.id,
      'race_change_impact:' || v_event.id::text || ':' || v_participant.participant_race_id::text
    )
    on conflict (participant_race_id, change_event_id, kind) do nothing
    returning id into v_delivery_id;

    -- Une livraison déjà créée par un tour précédent ne réenfile rien :
    -- rejouer l'analyse ne doit pas produire un second email.
    if v_delivery_id is not null then
      insert into private.outbox_events
        (event_type, aggregate_type, aggregate_id, payload, idempotency_key)
      values (
        'email.send',
        'notification_delivery',
        v_delivery_id,
        jsonb_build_object(
          'deliveryId', v_delivery_id,
          'kind', 'race_change_impact',
          'idempotencyKey', 'email.send:' || v_delivery_id::text
        ),
        'email.send:' || v_delivery_id::text
      )
      on conflict (idempotency_key) do nothing;
    end if;
  end loop;

  return v_created;
end;
$function$;

-- ============================================================
-- 02. Les alertes déjà créées après le départ
-- ============================================================

delete from public.participant_change_impacts i
using public.race_change_events ce, public.races r
where ce.id = i.change_event_id
  and r.id = ce.race_id
  and ce.created_at >= r.start_datetime
  and i.status = 'pending'
  and not exists (
    select 1 from private.notification_deliveries nd
    where nd.change_event_id = i.change_event_id
      and nd.participant_race_id = i.participant_race_id
  );

commit;
