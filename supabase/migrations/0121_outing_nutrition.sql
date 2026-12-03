-- PLUKA — Nutrition d'une sortie
-- File target: supabase/migrations/0121_outing_nutrition.sql
-- Référence : 00_PRODUCT_SPEC §19.3 ; NUTRITION_ENGINE §5, §6, §8, §62, §70 ;
-- 04_ENTITLEMENTS §57 à §60 ; décisions du 2026-12-03 ; migrations 0001
-- (`nutrition_plans.outing_id`), 0005 (RLS), 0102 à 0107 (réglages d'une
-- stratégie), 0120 (sorties).
--
-- 1. UNE STRATÉGIE PAR SORTIE
--
-- `nutrition_plans` porte déjà une sortie (0001 : `outing_id`, exclusif de
-- `race_plan_id`, unique par sortie) et sa lecture par le propriétaire (0005 :
-- `user_owns_nutrition_plan`). Rien ne l'écrivait : cette migration ajoute
-- l'écriture, comme pour une course, par fonction et jamais en direct.
--
-- La sortie n'a qu'une stratégie, réécrite à chaque réglage : pas de version
-- de Plan à suivre, sa timeline se recalcule depuis la trace, la durée visée
-- et les points à chaque lecture (NUTRITION_ENGINE §8, §62).
--
-- 2. UNE INTERFACE PLUS LÉGÈRE (00 §19.3, décision du 2026-12-03)
--
-- Les cibles, la part d'eau, les produits choisis et les contenants. Le
-- placement reste Intelligent, sans réserve, sans sacs ni Assistance, sans
-- prise modifiée une à une, sans conditions : les colonnes gardent leurs
-- valeurs par défaut.
--
-- 3. LE DROIT
--
-- Régler la Nutrition d'une sortie suit le droit de la modifier
-- (`outing.edit`, 04 §57 à §60) : le domaine le décide, comme partout
-- (`db` ne décide jamais d'un entitlement). La fonction garantit la propriété
-- de la sortie et des produits choisis. Désactiver reste toujours permis : on
-- ne retient pas un coureur dans une fonctionnalité.
--
-- 4. LA COURSE LIÉE N'EST JAMAIS TOUCHÉE
--
-- Reprendre les réglages de la course liée se fait à l'écran, en pré-remplissant
-- la modale : rien ici n'écrit dans la stratégie d'une course (N35, §70).

begin;

-- ============================================================
-- 1. Régler la Nutrition d'une sortie
-- ============================================================

create or replace function public.save_outing_nutrition(
  p_outing_id uuid,
  p_carbs_g_per_hour numeric,
  p_hydration_ml_per_hour integer,
  p_sodium_mg_per_hour integer,
  p_caffeine_total_mg integer,
  p_water_share_percent numeric,
  p_user_product_ids uuid[],
  p_flask_count integer,
  p_flask_capacity_ml integer,
  p_bladder_ml integer,
  p_engine_version text,
  p_engine_config_version text,
  p_input_hash text,
  p_input_snapshot jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if not private.user_owns_outing(p_outing_id) then
    raise exception 'sortie introuvable' using errcode = '42501';
  end if;

  -- Comme pour une course (0104) : seuls les produits du coureur.
  if exists (
    select 1 from unnest(coalesce(p_user_product_ids, '{}'::uuid[])) as wanted(id)
    where not exists (
      select 1 from public.user_nutrition_products u
      where u.id = wanted.id and u.user_id = v_user
    )
  ) then
    raise exception 'produit introuvable' using errcode = '42501';
  end if;

  insert into public.nutrition_plans (
    outing_id, carbs_target_g_per_hour, hydration_target_ml_per_hour,
    sodium_target_mg_per_hour, caffeine_target_total_mg, water_share_percent,
    selected_user_product_ids, flask_count, flask_capacity_ml, bladder_ml,
    engine_version, engine_config_version, enabled,
    input_hash, input_snapshot, generated_at, confirmed_at, last_recalculated_at
  )
  values (
    p_outing_id, p_carbs_g_per_hour, p_hydration_ml_per_hour,
    p_sodium_mg_per_hour, p_caffeine_total_mg, p_water_share_percent,
    coalesce(p_user_product_ids, '{}'::uuid[]), p_flask_count, p_flask_capacity_ml, p_bladder_ml,
    p_engine_version, p_engine_config_version, true,
    p_input_hash, coalesce(p_input_snapshot, '{}'::jsonb), now(), now(), now()
  )
  on conflict (outing_id) where outing_id is not null
  do update set
    carbs_target_g_per_hour = excluded.carbs_target_g_per_hour,
    hydration_target_ml_per_hour = excluded.hydration_target_ml_per_hour,
    sodium_target_mg_per_hour = excluded.sodium_target_mg_per_hour,
    caffeine_target_total_mg = excluded.caffeine_target_total_mg,
    water_share_percent = excluded.water_share_percent,
    selected_user_product_ids = excluded.selected_user_product_ids,
    flask_count = excluded.flask_count,
    flask_capacity_ml = excluded.flask_capacity_ml,
    bladder_ml = excluded.bladder_ml,
    enabled = true,
    engine_version = excluded.engine_version,
    engine_config_version = excluded.engine_config_version,
    input_hash = excluded.input_hash,
    input_snapshot = excluded.input_snapshot,
    generated_at = now(),
    confirmed_at = now(),
    last_recalculated_at = now(),
    updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.save_outing_nutrition(
  uuid, numeric, integer, integer, integer, numeric, uuid[], integer, integer, integer,
  text, text, text, jsonb
) from public, anon;
grant execute on function public.save_outing_nutrition(
  uuid, numeric, integer, integer, integer, numeric, uuid[], integer, integer, integer,
  text, text, text, jsonb
) to authenticated;

-- ============================================================
-- 2. Désactiver la Nutrition d'une sortie
-- ============================================================

-- Les réglages restent, pour une réactivation. Sans stratégie, rien à faire.
create or replace function public.disable_outing_nutrition(p_outing_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.user_owns_outing(p_outing_id) then
    raise exception 'sortie introuvable' using errcode = '42501';
  end if;

  update public.nutrition_plans
  set enabled = false,
      updated_at = now()
  where outing_id = p_outing_id;
end;
$$;

revoke all on function public.disable_outing_nutrition(uuid) from public, anon;
grant execute on function public.disable_outing_nutrition(uuid) to authenticated;

-- ============================================================
-- 3. export_my_data : la Nutrition d'une sortie rejoint la sortie
-- ============================================================

create or replace function public.export_my_data()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_races uuid[];
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  v_races := array(select id from public.participant_races where user_id = v_user);

  return jsonb_build_object(
    'exportedAt', now(),
    'account', (select to_jsonb(u) from public.users u where u.id = v_user),
    'trailProfile', (select to_jsonb(t) from public.trail_profiles t where t.user_id = v_user),
    'participations', coalesce((
      select jsonb_agg(
        to_jsonb(pr) || jsonb_build_object(
          'race', (select jsonb_build_object('id', r.id, 'name', r.name) from public.races r where r.id = pr.race_id),
          'settings', (select jsonb_agg(to_jsonb(s)) from public.participant_race_settings s where s.participant_race_id = pr.id),
          'plans', (
            select jsonb_agg(
              (to_jsonb(p) - 'input_hash') || jsonb_build_object(
                'waypoints', (select jsonb_agg(to_jsonb(w) order by w.sort_order) from public.plan_waypoints w where w.race_plan_id = p.id),
                'segments', (select jsonb_agg(to_jsonb(sg)) from public.plan_segments sg where sg.race_plan_id = p.id),
                'nutrition', (
                  select jsonb_agg(
                    (to_jsonb(n) - 'input_hash') || jsonb_build_object(
                      'waypoints', (
                        select jsonb_agg(
                          to_jsonb(nw) || jsonb_build_object(
                            'items', (select jsonb_agg(to_jsonb(ni)) from public.nutrition_waypoint_items ni where ni.nutrition_waypoint_id = nw.id)
                          ) order by nw.sort_order)
                        from public.nutrition_waypoints nw where nw.nutrition_plan_id = n.id
                      ),
                      'conditions', (
                        select jsonb_agg(
                          to_jsonb(nc) || jsonb_build_object(
                            'ranges', (select jsonb_agg(to_jsonb(ncr) order by ncr.start_elapsed_seconds) from public.nutrition_condition_ranges ncr where ncr.nutrition_condition_id = nc.id)
                          ) order by nc.condition_type)
                        from public.nutrition_conditions nc where nc.nutrition_plan_id = n.id
                      )
                    ))
                  from public.nutrition_plans n where n.race_plan_id = p.id
                )
              ) order by p.version)
            from public.race_plans p where p.participant_race_id = pr.id
          ),
          'equipment', (select jsonb_agg(to_jsonb(e)) from public.participant_equipment e where e.participant_race_id = pr.id),
          'bags', (
            select jsonb_agg(to_jsonb(b) || jsonb_build_object(
              'items', (select jsonb_agg(to_jsonb(bi)) from public.bag_items bi where bi.bag_id = b.id)))
            from public.bags b where b.participant_race_id = pr.id
          ),
          'bag_suggestions_dismissed', (
            select jsonb_agg(d.suggestion_key order by d.created_at)
            from public.bag_suggestion_dismissals d where d.participant_race_id = pr.id
          ),
          'tasks', (select jsonb_agg(to_jsonb(tk)) from public.tasks tk where tk.participant_race_id = pr.id),
          'assistants', (
            select jsonb_agg(to_jsonb(a) || jsonb_build_object(
              'assignments', (
                select jsonb_agg(to_jsonb(aa) || jsonb_build_object(
                  'items', (select jsonb_agg(to_jsonb(ai)) from public.assistance_items ai where ai.assistance_assignment_id = aa.id)))
                from public.assistance_assignments aa where aa.assistant_id = a.id)))
            from public.race_assistants a where a.participant_race_id = pr.id
          ),
          'emergencyContacts', (select jsonb_agg(to_jsonb(ec)) from public.emergency_contacts ec where ec.participant_race_id = pr.id),
          'aidNotes', (select jsonb_agg(to_jsonb(an)) from public.participant_aid_notes an where an.participant_race_id = pr.id),
          'postRaceReviews', (select jsonb_agg(to_jsonb(rv)) from public.post_race_reviews rv where rv.participant_race_id = pr.id),
          'repereEstimates', (select jsonb_agg(to_jsonb(re)) from public.repere_estimates re where re.participant_race_id = pr.id),
          'importedByOrganizer', jsonb_build_object(
            'demographics', (select to_jsonb(d) from private.participant_demographics d where d.participant_race_id = pr.id),
            'performanceSignals', (select jsonb_agg(to_jsonb(ps)) from private.participant_performance_signals ps where ps.participant_race_id = pr.id)
          )
        ) order by pr.created_at)
      from public.participant_races pr where pr.id = any(v_races)
    ), '[]'::jsonb),
    'outings', coalesce((
      select jsonb_agg(to_jsonb(o) || jsonb_build_object(
        'waypoints', (select jsonb_agg(to_jsonb(ow)) from public.outing_waypoints ow where ow.outing_id = o.id),
        'equipment', (select jsonb_agg(to_jsonb(oe)) from public.outing_equipment oe where oe.outing_id = o.id),
        'feedback', (select jsonb_agg(to_jsonb(ofb)) from public.outing_feedback ofb where ofb.outing_id = o.id),
        'nutrition', (select to_jsonb(n) - 'input_hash' from public.nutrition_plans n where n.outing_id = o.id)
      ) order by o.created_at)
      from public.outings o where o.user_id = v_user
    ), '[]'::jsonb),
    'nutritionProducts', (select jsonb_agg(to_jsonb(np)) from public.user_nutrition_products np where np.user_id = v_user),
    'libraryTemplates', (select jsonb_agg(to_jsonb(lt)) from public.library_templates lt where lt.user_id = v_user),
    'equipmentLibrary', (select jsonb_agg(to_jsonb(ei) order by ei.label) from public.user_equipment_items ei where ei.user_id = v_user),
    'conversations', (
      select jsonb_agg(to_jsonb(c) || jsonb_build_object(
        'messages', (select jsonb_agg(to_jsonb(m) order by m.created_at) from public.pluka_messages m where m.conversation_id = c.id)))
      from public.pluka_conversations c where c.user_id = v_user
    ),
    'community', jsonb_build_object(
      'threads', (select jsonb_agg(to_jsonb(th)) from public.community_threads th where th.author_user_id = v_user),
      'posts', (select jsonb_agg(to_jsonb(po)) from public.community_posts po where po.author_user_id = v_user),
      'reactions', (select jsonb_agg(to_jsonb(cr)) from public.community_reactions cr where cr.user_id = v_user),
      'reports', (select jsonb_agg(to_jsonb(rp)) from public.community_reports rp where rp.reporter_user_id = v_user)
    ),
    'access', jsonb_build_object(
      'entitlements', (select jsonb_agg(to_jsonb(en)) from public.entitlements en where en.user_id = v_user),
      'betaAccess', (select jsonb_agg(to_jsonb(bg)) from public.beta_access_grants bg where bg.user_id = v_user),
      'purchases', (select jsonb_agg(to_jsonb(pu)) from public.purchases pu where pu.user_id = v_user),
      'usage', (select jsonb_agg(to_jsonb(us)) from public.entitlement_usage us where us.user_id = v_user)
    ),
    'repereCalibration', (select jsonb_agg(to_jsonb(rc)) from public.repere_calibration_pairs rc where rc.user_id = v_user),
    'organizations', (
      select jsonb_agg(jsonb_build_object('organizationId', m.organization_id, 'name', o.name, 'role', m.role, 'since', m.created_at))
      from public.organization_members m join public.organizations o on o.id = m.organization_id
      where m.user_id = v_user
    )
  );
end;
$$;

commit;
