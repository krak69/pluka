-- PLUKA — 0165 · Une information extraite rattachée à son épreuve
-- Référence : SOURCES_EXTRACTION §27.1 · AGENTS §13, §19, §28
--
-- Jusqu'ici, un candidat extrait d'une source était copié sur chaque course de
-- sa portée : un règlement d'édition qui décrit neuf épreuves produisait le
-- matériel du 160 km pour le 13 km aussi. Le modèle reçoit désormais la liste
-- des épreuves couvertes et peut désigner celle que le document vise.
--
-- 1. `worker_read_source_races` : les épreuves d'une source, selon la même
--    règle de portée que l'écriture des candidats (portée explicite, sinon les
--    courses de l'édition). Lecture serveur, service_role seul.
-- 2. `record_fact_candidates` : un candidat qui nomme exactement une course de
--    la portée n'est écrit que pour elle. Sans nom, ou avec un nom qui ne
--    désigne pas une seule course, rien ne change.

begin;

-- ============================================================
-- 01. Les épreuves couvertes par une source
-- ============================================================

create or replace function public.worker_read_source_races(p_snapshot_id uuid)
returns table (race_id uuid, race_name text)
language sql
stable
security definer
set search_path = ''
as $$
  with source as (
    select s.source_id, src.edition_id
    from public.source_snapshots s
    join public.sources src on src.id = s.source_id
    where s.id = p_snapshot_id
  ),
  scoped as (
    select scope.race_id
    from public.source_race_scopes scope
    join source on source.source_id = scope.source_id
  )
  select r.id, r.name
  from public.races r
  where (exists (select 1 from scoped) and r.id in (select race_id from scoped))
     or (not exists (select 1 from scoped)
         and r.edition_id = (select edition_id from source))
  order by r.name, r.id;
$$;

revoke all on function public.worker_read_source_races(uuid) from public, anon, authenticated;
grant execute on function public.worker_read_source_races(uuid) to service_role;

-- ============================================================
-- 02. Écriture des candidats, rattachés à l'épreuve nommée
-- ============================================================
-- Reprise de 0046 à l'identique, hormis le choix des courses visées.

create or replace function private.record_fact_candidates(
  p_run_id uuid,
  p_parse_run_id uuid,
  p_snapshot_id uuid,
  p_candidates jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_id uuid;
  v_edition_id uuid;
  v_race_ids uuid[];
  v_targets uuid[];
  v_race_id_match uuid[];
  v_race_name text;
  v_race_id uuid;
  v_candidate jsonb;
  v_evidence jsonb;
  v_candidate_id uuid;
  v_chunk_id uuid;
  v_block_id uuid;
  v_fact_id uuid;
  v_same boolean;
  v_status text;
  v_current_value text;
  v_count integer := 0;
begin
  select s.source_id, src.edition_id
  into v_source_id, v_edition_id
  from public.source_snapshots s
  join public.sources src on src.id = s.source_id
  where s.id = p_snapshot_id;

  if v_source_id is null then
    raise exception 'snapshot % inconnu', p_snapshot_id using errcode = 'no_data_found';
  end if;

  select array_agg(scope.race_id)
  into v_race_ids
  from public.source_race_scopes scope
  where scope.source_id = v_source_id;

  -- Sans portée explicite, la source vaut pour les courses de son édition.
  -- Le rattachement reste large et visible plutôt que muet : un candidat
  -- rattaché à trop de courses se rejette en revue, un candidat perdu ne se
  -- retrouve pas.
  if v_race_ids is null then
    select array_agg(r.id) into v_race_ids
    from public.races r
    where r.edition_id = v_edition_id;
  end if;

  if v_race_ids is null then
    return 0;
  end if;

  for v_candidate in select * from jsonb_array_elements(p_candidates)
  loop
    -- Le chunk de la preuve principale situe le candidat dans le découpage.
    select c.id into v_chunk_id
    from private.source_chunks c
    where c.parse_run_id = p_parse_run_id
      and c.chunk_index = (
        select (e->>'chunkIndex')::integer
        from jsonb_array_elements(v_candidate->'evidence') e
        where coalesce((e->>'isPrimary')::boolean, false)
        limit 1
      );

    -- 0165 : l'épreuve que le document désigne. Le nom vient de la liste que
    -- le worker a lue ici même (`worker_read_source_races`) ; il ne vaut que
    -- s'il désigne exactement une course de la portée. Sinon — nom absent,
    -- inconnu ou partagé par deux courses — le candidat garde la portée
    -- entière : rattaché trop large, il se rejette en revue ; perdu, il ne se
    -- retrouve pas.
    v_targets := v_race_ids;
    v_race_name := nullif(btrim(v_candidate->>'raceName'), '');

    if v_race_name is not null then
      select array_agg(r.id) into v_race_id_match
      from public.races r
      where r.id = any(v_race_ids)
        and r.name = v_race_name;

      if cardinality(v_race_id_match) = 1 then
        v_targets := v_race_id_match;
      end if;
    end if;

    foreach v_race_id in array v_targets
    loop
      -- §36 : « comparer les candidats aux facts courants ». La comparaison est
      -- une LECTURE. Rien n'est écrit dans `race_facts`, et le fait existant
      -- reste exactement ce qu'il était.
      select f.id,
             (v.value_text is not distinct from nullif(v_candidate->>'valueText', '')
              and v.value_number is not distinct from (nullif(v_candidate->>'valueNumber', ''))::numeric
              -- 0046 : pour un matériel, l'exigence fait partie de la valeur.
              -- Un règlement qui passe la veste de « recommandée » à
              -- « obligatoire » contredit la version publiée (§82, S14) ; une
              -- exigence que le document ne dit pas ne contredit rien.
              and (f.category <> 'equipment'
                   or nullif(v_candidate->'valueJson'->>'requirement', '') is null
                   or v.value_json->>'requirement' is not distinct from
                      v_candidate->'valueJson'->>'requirement')),
             v.value_text
      into v_fact_id, v_same, v_current_value
      from public.race_facts f
      left join public.race_fact_versions v on v.id = f.current_version_id
      where f.race_id = v_race_id
        and f.fact_key = v_candidate->>'factKey';

      -- Un candidat qui contredit une valeur publiée n'écrase rien : il est
      -- signalé comme tel et attend un humain (§30, §38).
      v_status := case
        when v_fact_id is not null and coalesce(v_same, false) = false then 'conflict'
        when v_candidate->>'reviewState' = 'needs_review' then 'needs_review'
        else 'detected'
      end;

      insert into private.fact_candidates
        (extraction_run_id, race_id, source_chunk_id, category, fact_key,
         value_text, value_number, unit, value_json,
         confidence, confidence_label, status, matched_fact_id, notes, origin,
         valid_from, valid_to)
      values (
        p_run_id,
        v_race_id,
        v_chunk_id,
        (v_candidate->>'factType')::public.fact_category,
        v_candidate->>'factKey',
        nullif(v_candidate->>'valueText', ''),
        (nullif(v_candidate->>'valueNumber', ''))::numeric,
        nullif(v_candidate->>'unit', ''),
        case when v_candidate->'valueJson' = 'null'::jsonb then null else v_candidate->'valueJson' end,
        -- §28 : la confiance est « seulement un signal de tri », pas une
        -- probabilité. La colonne numérique reste vide, l'étiquette suffit.
        null,
        v_candidate->>'confidence',
        v_status,
        v_fact_id,
        nullif(v_candidate->>'notes', ''),
        v_candidate->>'origin',
        (nullif(v_candidate->>'validFrom', ''))::date,
        (nullif(v_candidate->>'validTo', ''))::date
      )
      returning id into v_candidate_id;

      -- §38 : le conflit est matérialisé, pas seulement signalé sur le
      -- candidat. C'est lui que la revue de §40 ouvrira.
      if v_status = 'conflict' then
        insert into private.conflict_reports
          (race_id, fact_key, existing_fact_id, candidate_id, conflict_type, details)
        values (
          v_race_id,
          v_candidate->>'factKey',
          v_fact_id,
          v_candidate_id,
          'published_fact_conflict',
          jsonb_build_object(
            'publishedValue', v_current_value,
            'candidateValue', v_candidate->>'valueText',
            'origin', v_candidate->>'origin'
          )
        );
      end if;

      for v_evidence in select * from jsonb_array_elements(v_candidate->'evidence')
      loop
        -- §20 : la preuve descend au block, donc à une page, une section et un
        -- locator dans le document d'origine.
        select b.id into v_block_id
        from private.source_blocks b
        where b.extraction_run_id = p_parse_run_id
          and b.block_index = (v_evidence->>'blockIndex')::integer;

        select c.id into v_chunk_id
        from private.source_chunks c
        where c.parse_run_id = p_parse_run_id
          and c.chunk_index = (nullif(v_evidence->>'chunkIndex', ''))::integer;

        if v_block_id is null and v_chunk_id is null then
          continue;
        end if;

        insert into private.fact_candidate_evidence
          (candidate_id, source_chunk_id, source_block_id, page_number,
           section_path, locator, excerpt, is_primary)
        values (
          v_candidate_id,
          v_chunk_id,
          v_block_id,
          nullif(v_evidence->>'pageNumber', '')::integer,
          coalesce(v_evidence->'sectionPath', '[]'::jsonb),
          coalesce(v_evidence->'locator', '{}'::jsonb),
          nullif(v_evidence->>'excerpt', ''),
          coalesce((v_evidence->>'isPrimary')::boolean, false)
        );
      end loop;

      v_count := v_count + 1;
    end loop;
  end loop;

  return v_count;
end;
$$;

revoke all on function private.record_fact_candidates(uuid, uuid, uuid, jsonb) from public, anon, authenticated;

commit;
