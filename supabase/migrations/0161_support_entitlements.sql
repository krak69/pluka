-- PLUKA V1 — Droits accordés par le support
-- File target: supabase/migrations/0161_support_entitlements.sql
-- Référence : docs/04_ENTITLEMENTS.md §22, §24, §69, §70, §95, §96
--
-- POURQUOI
--
-- §95 : un admin PLUKA peut créer un droit support, le révoquer, le prolonger,
-- chaque geste audité. §96 : source `support` et raison interne obligatoire,
-- « éviter les modifications manuelles directes SQL sans audit ». Rien ne le
-- permettait : corriger le droit d'un coureur passait par psql.
--
-- Décision de Clément du 2026-12-16 : deux natures seulement — un Race Pass
-- sur une course où le coureur est inscrit, ou un PLUKA+ global temporaire.
-- Toujours une date de fin et une raison interne.
--
-- CE QUE LA MIGRATION LIVRE
--
-- 1. `grant_reason` et `granted_by_user_id` sur `entitlements` ; un droit
--    `support` sans raison est refusé par le schéma (§69 : invariants en base).
-- 2. Un droit échu se clôt quand un droit de même portée arrive. Rien ne
--    passait `active` à `expired` à l'échéance : le résolveur ignore bien un
--    droit échu (§22), mais les index uniques de 0001 le voient encore. Un
--    Race Pass support échu aurait fait échouer en silence l'achat suivant
--    (paiement encaissé, aucun droit — 0088 `on conflict do nothing`). Le
--    déclencheur clôt le droit échu juste avant l'insertion, sur tous les
--    chemins : achat, vente partenaire, accès inclus, support.
-- 3. Accorder, changer la date de fin, révoquer — admin PLUKA seulement,
--    jamais Support (comme l'accès bêta, 0073 : un droit commercial ne se pose
--    pas depuis le support). Seuls les droits `support` se modifient ici : un
--    achat se rembourse, il ne se révoque pas d'un clic (§105).
-- 4. La fiche utilisateur rend, pour chaque droit, l'identifiant, la course
--    visée, l'état effectif (`expired` à l'échéance) et les raisons.
-- 5. Support relit la liste des courses d'un utilisateur : 0084 l'avait
--    oubliée dans la liste des lectures ouvertes de 0035, et la fiche
--    utilisateur échouait pour lui.

begin;

-- ============================================================
-- 1. Raison et auteur d'un droit support
-- ============================================================

alter table public.entitlements
  add column grant_reason text,
  add column granted_by_user_id uuid references public.users(id) on delete set null;

alter table public.entitlements
  add constraint entitlements_support_reason_check check (
    source <> 'support'
    or (grant_reason is not null and length(btrim(grant_reason)) between 1 and 500)
  );

comment on column public.entitlements.grant_reason is
  'Raison interne d''un droit accordé par PLUKA (source support, §96). Jamais lue par le résolveur.';
comment on column public.entitlements.granted_by_user_id is
  'Membre de l''équipe PLUKA qui a accordé le droit (0161).';

-- ============================================================
-- 2. Un droit échu cède la place
-- ============================================================

create function private.close_lapsed_entitlements()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'active' then
    return new;
  end if;

  if new.kind = 'plus' then
    update public.entitlements
    set status = 'expired'
    where kind = 'plus' and user_id = new.user_id
      and status = 'active' and ends_at is not null and ends_at <= now();
  else
    update public.entitlements
    set status = 'expired'
    where kind = new.kind and participant_race_id = new.participant_race_id
      and status = 'active' and ends_at is not null and ends_at <= now();
  end if;

  return new;
end;
$$;

create trigger trg_entitlements_close_lapsed
  before insert on public.entitlements
  for each row execute function private.close_lapsed_entitlements();

revoke all on function private.close_lapsed_entitlements() from public, anon, authenticated;

-- ============================================================
-- 3. Accorder
-- ============================================================

/*
 * `p_kind` : `race_pass` (avec la participation visée) ou `plus` (sans).
 * Rend l'identifiant du droit créé.
 */
create function public.admin_grant_support_entitlement(
  p_user_id uuid,
  p_kind text,
  p_participant_race_id uuid,
  p_ends_at timestamptz,
  p_reason text
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(btrim(p_reason), '');
  v_coverage text;
  v_id uuid;
begin
  perform private.assert_pluka_admin('admin_grant_support_entitlement');

  if v_reason is null or length(v_reason) > 500 then
    raise exception 'raison interne obligatoire (500 caractères au plus)' using errcode = '22023';
  end if;

  if p_ends_at is null or p_ends_at <= now() then
    raise exception 'la date de fin doit être dans le futur' using errcode = '22023';
  end if;

  if not exists (select 1 from public.users u where u.id = p_user_id) then
    raise exception 'utilisateur introuvable' using errcode = 'P0002';
  end if;

  if p_kind = 'plus' then
    if p_participant_race_id is not null then
      raise exception 'PLUKA+ est global : aucune course à viser' using errcode = '22023';
    end if;

    if exists (
      select 1 from public.entitlements e
      where e.user_id = p_user_id and e.kind = 'plus' and e.status = 'active'
        and (e.ends_at is null or e.ends_at > now())
    ) then
      raise exception 'ce compte a déjà PLUKA+' using errcode = '23505';
    end if;

    insert into public.entitlements
      (kind, source, status, scope_type, user_id, ends_at, grant_reason, granted_by_user_id)
    values
      ('plus', 'support', 'active', 'global', p_user_id, p_ends_at, v_reason, (select auth.uid()))
    returning id into v_id;

  elsif p_kind = 'race_pass' then
    if not exists (
      select 1 from public.participant_races pr
      where pr.id = p_participant_race_id and pr.user_id = p_user_id
    ) then
      raise exception 'participation introuvable pour ce compte' using errcode = 'P0002';
    end if;

    -- §70, §74, §75 : comme à l'achat, rien à ajouter sur une course couverte.
    v_coverage := private.race_pass_coverage(p_participant_race_id);
    if v_coverage is not null then
      raise exception 'course déjà couverte (%)', v_coverage using errcode = '23505';
    end if;

    insert into public.entitlements
      (kind, source, status, scope_type, user_id, participant_race_id, ends_at,
       grant_reason, granted_by_user_id)
    values
      ('race_pass', 'support', 'active', 'participant_race', p_user_id, p_participant_race_id,
       p_ends_at, v_reason, (select auth.uid()))
    returning id into v_id;

  else
    raise exception 'nature de droit inconnue : %', p_kind using errcode = '22023';
  end if;

  -- La raison reste sur le droit : le journal garde l'identifiant, pas le texte.
  perform private.record_audit(
    'entitlement.support_grant',
    'entitlements',
    v_id,
    jsonb_build_object('userId', p_user_id, 'kind', p_kind, 'endsAt', p_ends_at)
  );

  return v_id;
end;
$$;

-- ============================================================
-- 4. Changer la date de fin, révoquer
-- ============================================================

/* Le droit support visé, verrouillé, s'il est encore en cours. */
create function private.lock_open_support_entitlement(p_entitlement_id uuid)
returns public.entitlements
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.entitlements%rowtype;
begin
  select * into v_row from public.entitlements where id = p_entitlement_id for update;

  if not found then
    raise exception 'droit introuvable' using errcode = 'P0002';
  end if;

  if v_row.source <> 'support' then
    raise exception 'seul un droit accordé par PLUKA se modifie ici' using errcode = '55000';
  end if;

  if v_row.status <> 'active' or (v_row.ends_at is not null and v_row.ends_at <= now()) then
    raise exception 'ce droit est déjà clos' using errcode = '55000';
  end if;

  return v_row;
end;
$$;

/* Prolonger ou avancer la fin d'un droit support en cours. */
create function public.admin_set_support_entitlement_end(
  p_entitlement_id uuid,
  p_ends_at timestamptz
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.entitlements%rowtype;
begin
  perform private.assert_pluka_admin('admin_set_support_entitlement_end');

  v_row := private.lock_open_support_entitlement(p_entitlement_id);

  if p_ends_at is null or p_ends_at <= now() then
    raise exception 'la date de fin doit être dans le futur' using errcode = '22023';
  end if;

  update public.entitlements set ends_at = p_ends_at where id = p_entitlement_id;

  perform private.record_audit(
    'entitlement.support_end',
    'entitlements',
    p_entitlement_id,
    jsonb_build_object('userId', v_row.user_id, 'previousEndsAt', v_row.ends_at, 'endsAt', p_ends_at)
  );
end;
$$;

create function public.admin_revoke_support_entitlement(p_entitlement_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(btrim(p_reason), '');
  v_row public.entitlements%rowtype;
begin
  perform private.assert_pluka_admin('admin_revoke_support_entitlement');

  if v_reason is null or length(v_reason) > 500 then
    raise exception 'raison de la révocation obligatoire (500 caractères au plus)'
      using errcode = '22023';
  end if;

  v_row := private.lock_open_support_entitlement(p_entitlement_id);

  update public.entitlements
  set status = 'revoked', revoked_at = now(), revoke_reason = v_reason,
      revoked_by_user_id = (select auth.uid())
  where id = p_entitlement_id;

  perform private.record_audit(
    'entitlement.support_revoke',
    'entitlements',
    p_entitlement_id,
    jsonb_build_object('userId', v_row.user_id, 'kind', v_row.kind)
  );
end;
$$;

-- ============================================================
-- 5. La fiche utilisateur
-- ============================================================

create or replace function public.admin_get_user(p_user_id uuid)
returns table (
  user_id uuid,
  email text,
  first_name text,
  last_name text,
  locale text,
  timezone text,
  platform_role public.platform_role,
  entitlement_level text,
  entitlements_detail jsonb,
  races_count bigint,
  created_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_pluka_admin('admin_get_user');
  perform private.record_audit('user.read', 'users', p_user_id);

  return query select
    u.id,
    u.email::text,
    u.first_name,
    u.last_name,
    u.locale::text,
    u.timezone::text,
    u.platform_role,
    coalesce(
      (select case
                when bool_or(en.kind = 'plus') then 'plus'
                when bool_or(en.kind = 'organizer_included') then 'organizer_included'
                when bool_or(en.kind = 'race_pass') then 'race_pass'
              end
         from public.entitlements en
        where en.user_id = u.id
          and en.status = 'active'
          and (en.ends_at is null or en.ends_at > now())),
      'free'),
    coalesce(
      (select jsonb_agg(jsonb_build_object(
                'id', en.id,
                'kind', en.kind,
                'source', en.source,
                -- L'état effectif : un droit échu reste `active` en base
                -- jusqu'à ce qu'un autre prenne sa place (§22).
                'status', case
                            when en.status = 'active' and en.ends_at is not null
                              and en.ends_at <= now() then 'expired'
                            else en.status::text
                          end,
                'startsAt', en.starts_at,
                'endsAt', en.ends_at,
                'participantRaceId', en.participant_race_id,
                'raceLabel', case when r.id is null then null
                                  else ev.name || ' ' || ed.year::text || ' · ' || r.name end,
                'organizationName', o.name,
                'grantReason', en.grant_reason,
                'revokedAt', en.revoked_at,
                'revokeReason', en.revoke_reason)
              order by en.starts_at desc)
         from public.entitlements en
         left join public.participant_races pr on pr.id = en.participant_race_id
         left join public.races r on r.id = pr.race_id
         left join public.editions ed on ed.id = r.edition_id
         left join public.events ev on ev.id = ed.event_id
         left join public.organizations o on o.id = en.organization_id
        where en.user_id = u.id),
      '[]'::jsonb),
    (select count(*) from public.participant_races pr
      where pr.user_id = u.id and pr.status <> 'archived'),
    u.created_at
  from public.users u
  where u.id = p_user_id;
end;
$$;

-- ============================================================
-- 6. Support relit les courses d'un utilisateur
-- ============================================================

create or replace function private.staff_read_actions()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'admin_platform_counters',
    'admin_list_organizations',
    'admin_get_organization',
    'admin_search_users',
    'admin_get_user',
    'admin_list_user_participations',
    'admin_list_jobs',
    'admin_list_audit'
  ];
$$;

-- ============================================================
-- 7. Droits d'exécution
-- ============================================================

revoke all on function private.lock_open_support_entitlement(uuid) from public, anon, authenticated;

revoke all on function public.admin_grant_support_entitlement(uuid, text, uuid, timestamptz, text)
  from public, anon;
revoke all on function public.admin_set_support_entitlement_end(uuid, timestamptz) from public, anon;
revoke all on function public.admin_revoke_support_entitlement(uuid, text) from public, anon;
grant execute on function public.admin_grant_support_entitlement(uuid, text, uuid, timestamptz, text)
  to authenticated;
grant execute on function public.admin_set_support_entitlement_end(uuid, timestamptz) to authenticated;
grant execute on function public.admin_revoke_support_entitlement(uuid, text) to authenticated;

commit;
