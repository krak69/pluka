-- PLUKA — Supprimer un événement en brouillon (0173)
-- Référence : 02_DATA_MODEL §6.1 (décision du 2026-12-17) · SOURCES_EXTRACTION §9
--
-- Un brouillon raté (fiche créée trop tôt, événement de test) ne pouvait ni
-- s'archiver (rien n'a circulé) ni s'effacer. `admin_delete_draft_event`
-- l'efface, lui et tout ce qui en dépend, à des conditions strictes :
--
--   - administrateur PLUKA ;
--   - événement en brouillon, jamais publié (journal `event_status_transitions`) ;
--   - maintenu par PLUKA : un brouillon d'organisation reste à elle (AGENTS §82) ;
--   - aucune donnée de coureur ni d'organisateur : participant, fil de
--     communauté, import de participants, vente partenaire, demande rattachée.
--
-- Les snapshots sont immuables (SOURCES_EXTRACTION §9) : leur déclencheur
-- laisse passer la seule suppression faite par ce geste, pour les sources de
-- l'événement qu'il efface. Les restrictions de clés étrangères internes à
-- l'arbre (informations publiées citées par les barrières, le matériel,
-- l'assistance ; preuves citant un snapshot) sont levées dans l'ordre, avant
-- la cascade.

begin;

-- ============================================================
-- 01. Immuabilité des snapshots : une seule porte
-- ============================================================

create or replace function private.protect_source_snapshot_immutable()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public'
as $$
declare
  v_event text := nullif(current_setting('pluka.deleting_draft_event', true), '');
begin
  -- 0173 : la suppression d'un brouillon jamais publié efface ses snapshots.
  -- Le réglage n'est posé que par `admin_delete_draft_event`, le temps de sa
  -- transaction, et ne vaut que pour une source de cet événement encore en
  -- brouillon : il n'ouvre rien d'autre.
  if tg_op = 'DELETE' and v_event is not null and exists (
    select 1
    from public.sources s
    join public.editions ed on ed.id = s.edition_id
    join public.events e on e.id = ed.event_id
    where s.id = old.source_id
      and e.id::text = v_event
      and e.status = 'draft'
  ) then
    return old;
  end if;

  raise exception 'source_snapshots are immutable';
end;
$$;

-- ============================================================
-- 02. Le geste
-- ============================================================

create or replace function public.admin_delete_draft_event(p_event_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.events%rowtype;
  v_editions uuid[];
  v_races uuid[];
  v_sources uuid[];
  v_summary jsonb;
begin
  perform private.assert_pluka_admin('admin_delete_draft_event');

  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'evenement introuvable' using errcode = 'P0002';
  end if;

  if v_event.status <> 'draft' then
    raise exception 'seul un brouillon se supprime ; un evenement publie s''archive'
      using errcode = '55000';
  end if;

  if exists (
    select 1 from public.event_status_transitions t
    where t.event_id = p_event_id and t.to_status = 'published'
  ) then
    raise exception 'cet evenement a deja ete publie : il s''archive'
      using errcode = '55000';
  end if;

  if v_event.organization_id is not null then
    raise exception 'un brouillon d''organisation reste a l''organisation'
      using errcode = '55000';
  end if;

  select coalesce(array_agg(ed.id), '{}') into v_editions
  from public.editions ed where ed.event_id = p_event_id;

  select coalesce(array_agg(r.id), '{}') into v_races
  from public.races r where r.edition_id = any (v_editions);

  if exists (select 1 from public.participant_races pr where pr.race_id = any (v_races))
     or exists (
       select 1 from public.community_threads ct
       where ct.edition_id = any (v_editions) or ct.race_id = any (v_races)
     )
     or exists (select 1 from public.participant_imports pi where pi.edition_id = any (v_editions))
     or exists (select 1 from public.partner_sale_lines ps where ps.edition_id = any (v_editions))
     or exists (select 1 from public.race_requests rq where rq.event_id = p_event_id)
  then
    raise exception 'cet evenement porte des donnees de coureurs ou d''organisateurs'
      using errcode = '55000';
  end if;

  select coalesce(array_agg(s.id), '{}') into v_sources
  from public.sources s where s.edition_id = any (v_editions);

  v_summary := jsonb_build_object(
    'name', v_event.name,
    'slug', v_event.slug,
    'editions', cardinality(v_editions),
    'races', cardinality(v_races),
    'sources', cardinality(v_sources)
  );

  -- Restrictions internes à l'arbre, levées avant la cascade.
  delete from public.race_cutoffs where race_id = any (v_races);
  delete from public.race_assistance_rules where race_id = any (v_races);
  delete from public.race_equipment_requirements where race_id = any (v_races);
  delete from public.enrichment_imports where race_id = any (v_races);
  delete from public.fact_sources where source_id = any (v_sources);
  -- Les propositions des épreuves, puis toute preuve qui cite un snapshot
  -- effacé : une preuve ne survit pas sans le texte qu'elle cite.
  delete from private.fact_candidates where race_id = any (v_races);
  delete from private.fact_candidate_evidence ev
  where ev.source_block_id in (
          select b.id from private.source_blocks b
          join public.source_snapshots sn on sn.id = b.source_snapshot_id
          where sn.source_id = any (v_sources))
     or ev.source_chunk_id in (
          select c.id from private.source_chunks c
          join public.source_snapshots sn on sn.id = c.source_snapshot_id
          where sn.source_id = any (v_sources));

  perform set_config('pluka.deleting_draft_event', p_event_id::text, true);
  delete from public.source_snapshots where source_id = any (v_sources);
  perform set_config('pluka.deleting_draft_event', '', true);

  -- Le journal d'abord : l'audit cite l'événement par son identifiant, qui ne
  -- sera plus résolu, et garde son nom dans `before_data`.
  insert into private.audit_logs
    (actor_user_id, organization_id, action, entity_table, entity_id, before_data)
  values (v_actor, null, 'event.delete_draft', 'events', p_event_id, v_summary);

  -- Épreuves, éditions et tout leur contenu partent en cascade avec l'événement,
  -- comme le lien de fiche d'une course demandée (`race_request_drafts`).
  delete from public.races where id = any (v_races);
  delete from public.sources where id = any (v_sources);
  delete from public.events where id = p_event_id;

  return v_summary;
end;
$$;

comment on function public.admin_delete_draft_event(uuid) is
  'Efface un événement en brouillon jamais publié, maintenu par PLUKA et sans donnée de coureur ni d''organisateur, avec tout son contenu et ses sources (0173, 02_DATA_MODEL §6.1). Journalisé.';

revoke all on function public.admin_delete_draft_event(uuid) from public, anon;
grant execute on function public.admin_delete_draft_event(uuid) to authenticated;

commit;
