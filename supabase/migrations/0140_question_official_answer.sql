-- PLUKA — Questions participants agrégées, tranche 2 : la réponse officielle
-- Référence : 00_PRODUCT_SPEC §34.2 ; ACCEPTANCE AC-B2B-Q-05, AC-B2B-Q-06 ;
-- 02_DATA_MODEL §24.1 ; migrations 0043 (gestes sur les faits), 0045 (saisie
-- manuelle), 0139 (insights).
--
-- Boucle de §34.2 : question récurrente → manque détecté → réponse de
-- l'organisation → publication → information structurée → meilleures
-- réponses. Depuis une « information manquante », l'organisation publie une
-- réponse officielle : un fait de la course, dans la catégorie du thème, de
-- niveau « Officielle », versionné, sourcé par la saisie de l'organisation,
-- journalisé. Il apparaît dans Course et Demander à PLUKA le cite comme tout
-- fait publié ; il se corrige et se retire depuis Ma course · Informations.

begin;

-- ------------------------------------------------------------
-- 1. Publier
-- ------------------------------------------------------------

create or replace function public.publish_race_answer(
  p_race_id uuid,
  p_category public.fact_category,
  p_text text,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
  v_edition_id uuid;
  v_who record;
  v_source record;
  v_key text;
  v_fact_id uuid;
  v_version_id uuid;
begin
  if v_text is null or char_length(v_text) < 3 then
    raise exception 'une réponse se rédige' using errcode = '22023';
  end if;
  if char_length(v_text) > 1000 then
    raise exception 'réponse trop longue' using errcode = '22023';
  end if;
  if p_category is null then
    raise exception 'thème manquant' using errcode = '22023';
  end if;
  -- Le matériel porte une exigence structurée : il s'ajoute depuis Épreuves (0045).
  if p_category = 'equipment' then
    raise exception 'EQUIPMENT_USES_ITS_OWN_FORM' using errcode = '22023';
  end if;

  select r.edition_id into v_edition_id from public.races r where r.id = p_race_id;
  if v_edition_id is null then
    raise exception 'épreuve introuvable' using errcode = 'P0002';
  end if;

  select * into v_who from private.fact_gesture_authority(p_race_id);
  -- Une réponse officielle est la voix de l'organisation, pas celle de PLUKA.
  if v_who.authority <> 'organization_member' then
    raise exception 'OFFICIAL_AUTHORIZATION_REQUIRED' using errcode = '42501';
  end if;

  select * into v_source from private.manual_source_of(
    v_edition_id, v_who.actor_user_id, v_who.organization_id, true
  );

  v_key := 'answer/' || p_category::text || '/'
           || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);

  insert into public.race_facts (race_id, category, fact_key)
  values (p_race_id, p_category, v_key)
  returning id into v_fact_id;

  insert into public.race_fact_versions
    (fact_id, version_number, value_text, trust_level, workflow_status,
     created_by_user_id, published_by_user_id, validated_by_user_id,
     validated_by_organization_id, validated_at, published_at)
  values (
    v_fact_id, 1, v_text, 'official', 'published',
    v_who.actor_user_id, v_who.actor_user_id, v_who.actor_user_id,
    v_who.organization_id, now(), now()
  )
  returning id into v_version_id;

  insert into public.fact_sources
    (fact_version_id, source_id, source_snapshot_id, excerpt, is_primary)
  values (v_version_id, v_source.manual_source_id, v_source.manual_snapshot_id, null, true);

  update public.race_facts set current_version_id = v_version_id where id = v_fact_id;

  perform private.signal_fact_change(
    p_race_id, v_fact_id, v_key, p_category, 'published',
    null, v_version_id, p_note, v_who.actor_user_id, v_who.organization_id
  );

  insert into private.fact_publication_acts
    (race_id, fact_id, fact_version_id, action, actor_user_id, authority, actor_role,
     trust_level, published_value, note)
  values (
    p_race_id, v_fact_id, v_version_id, 'publish', v_who.actor_user_id, v_who.authority,
    v_who.actor_role, 'official', jsonb_build_object('valueText', v_text), p_note
  );

  insert into private.audit_logs (actor_user_id, organization_id, action, entity_table, entity_id, after_data)
  values (v_who.actor_user_id, v_who.organization_id, 'fact.publish', 'race_fact_versions', v_version_id,
          jsonb_build_object('factKey', v_key, 'trustLevel', 'official', 'manual', true,
                             'origin', 'question_insight'));

  return v_fact_id;
end;
$$;

comment on function public.publish_race_answer(uuid, public.fact_category, text, text) is
  'Questions agrégées (0140) : l''organisation publie une réponse officielle sur un thème. Fait versionné « Officielle », source « Saisie de l''organisation », journalisé, signalé aux Plans. Rôle editor ou plus.';

revoke all on function public.publish_race_answer(uuid, public.fact_category, text, text) from public, anon;
grant execute on function public.publish_race_answer(uuid, public.fact_category, text, text) to authenticated;

-- ------------------------------------------------------------
-- 2. Lecture : une information manquante sait si une réponse a suivi
-- ------------------------------------------------------------

create or replace function public.organizer_question_insights(p_race_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_generated timestamptz;
begin
  if not (private.user_can_manage_race(p_race_id, 'viewer') or private.is_pluka_staff()) then
    raise exception 'course inaccessible' using errcode = '42501';
  end if;

  -- Recalculé à l'ouverture quand le dernier calcul a plus de 15 minutes.
  select max(generated_at) into v_generated
  from public.question_insight_snapshots where race_id = p_race_id;
  if v_generated is null or v_generated < now() - interval '15 minutes' then
    perform private.refresh_question_insights(p_race_id);
    v_generated := now();
  end if;

  return jsonb_build_object(
    'windowDays', 7,
    'generatedAt', v_generated,
    'minimumGroup', 10,
    'themes', coalesce((
      select jsonb_agg(jsonb_build_object('theme', s.theme, 'participantCount', s.participant_count)
        order by s.participant_count desc, s.theme)
      from public.question_insight_snapshots s
      where s.race_id = p_race_id and s.kind = 'theme'), '[]'::jsonb),
    'documented', coalesce((
      select jsonb_agg(jsonb_build_object(
        'factId', s.official_answer_fact_id,
        'theme', s.theme,
        'participantCount', s.participant_count,
        'official', s.official_answer_available,
        'value', coalesce(v.value_text,
          case when v.value_number is null then null
               else trim(v.value_number::text || ' ' || coalesce(v.unit, '')) end))
        order by s.participant_count desc, s.theme)
      from public.question_insight_snapshots s
      left join public.race_facts f on f.id = s.official_answer_fact_id
      left join public.race_fact_versions v on v.id = f.current_version_id
        and v.workflow_status = 'published'
      where s.race_id = p_race_id and s.kind = 'documented'), '[]'::jsonb),
    'missing', coalesce((
      select jsonb_agg(jsonb_build_object(
        'theme', s.theme,
        'participantCount', s.participant_count,
        -- Une information publiée sur ce thème depuis le début de la fenêtre :
        -- les questions passées restent comptées, mais la réponse existe.
        'answerPublishedAt', (
          select max(v.published_at)
          from public.race_facts f
          join public.race_fact_versions v on v.id = f.current_version_id
          where f.race_id = p_race_id and f.archived_at is null
            and f.category::text = s.theme
            and v.workflow_status = 'published'
            and v.published_at >= s.window_start))
        order by s.participant_count desc, s.theme)
      from public.question_insight_snapshots s
      where s.race_id = p_race_id and s.kind = 'missing'), '[]'::jsonb)
  );
end;
$$;

comment on function public.organizer_question_insights(uuid) is
  'Questions participants agrégées (0139, 0140) : thèmes, informations beaucoup demandées, informations manquantes (et la date d''une réponse publiée depuis), sur 7 jours, chaque ligne d''au moins 10 participants. Membres de l''organisation de la course et équipe PLUKA ; recalculé à l''ouverture au-delà de 15 minutes.';

commit;
