-- PLUKA V1 — Tableau de bord de l'administration
-- File target: supabase/migrations/0164_admin_dashboard.sql
-- Référence : 03_PRIVACY_RLS §104 · 0028 (compteurs) · 0163 (mesure d'usage)
--
-- POURQUOI
--
-- La Vue d'ensemble devient un tableau de bord : ce qui attend l'équipe, puis
-- la marche de la plateforme. Trois lectures s'ajoutent aux compteurs de 0028 :
--
-- - `admin_platform_weeks` : par semaine (lundi, heure de Paris), les comptes
--   créés, les courses ajoutées, les Plans calculés, les questions posées à
--   PLUKA, les personnes actives, les Race Pass et PLUKA+ ouverts. Les
--   étapes viennent de `private.analytics_events` (0163), sur tous les
--   comptes ; les droits, de `public.entitlements`.
-- - `admin_platform_audience` : les comptes, la bêta (testeurs, réservations
--   en attente) et les droits en cours, par type.
-- - `admin_upcoming_editions` : les éditions qui partent bientôt, avec leurs
--   épreuves, leurs inscrits, combien ont activé leur course et calculé un Plan.
--
-- Ce ne sont que des totaux : aucune ligne ne nomme une personne, aucune ne
-- porte un contenu de préparation. Comme les compteurs de 0028, elles ne sont
-- pas journalisées et le support les lit (`private.staff_read_actions`).
-- `p_now` / `p_today` sont passés : pas d'horloge cachée dans les tests.

begin;

-- ============================================================
-- 01. Semaines
-- ============================================================

create function public.admin_platform_weeks(
  p_weeks integer default 12,
  p_now timestamptz default now()
)
returns table (
  week_start date,
  new_accounts bigint,
  races_added bigint,
  plans_generated bigint,
  questions_asked bigint,
  active_users bigint,
  race_passes bigint,
  plus_started bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_weeks integer := greatest(1, least(coalesce(p_weeks, 12), 26));
  v_current date := date_trunc('week', p_now at time zone 'Europe/Paris')::date;
begin
  perform private.assert_pluka_admin('admin_platform_weeks');

  return query
  with weeks as (
    select w::date as week_start
    from generate_series(v_current - (v_weeks - 1) * 7, v_current, interval '7 days') as w
  ),
  events as (
    select date_trunc('week', e.created_at at time zone 'Europe/Paris')::date as week_start,
      e.event_name, e.user_id
    from private.analytics_events e
    where e.created_at >= (v_current - (v_weeks - 1) * 7)::timestamp at time zone 'Europe/Paris'
  ),
  rights as (
    select date_trunc('week', en.created_at at time zone 'Europe/Paris')::date as week_start,
      en.kind
    from public.entitlements en
    where en.created_at >= (v_current - (v_weeks - 1) * 7)::timestamp at time zone 'Europe/Paris'
  )
  select w.week_start,
    (select count(*) from events e where e.week_start = w.week_start and e.event_name = 'account_created'),
    (select count(*) from events e where e.week_start = w.week_start and e.event_name = 'race_added'),
    (select count(*) from events e where e.week_start = w.week_start and e.event_name = 'plan_generated'),
    (select count(*) from events e where e.week_start = w.week_start and e.event_name = 'question_asked'),
    (select count(distinct e.user_id) from events e where e.week_start = w.week_start),
    (select count(*) from rights r where r.week_start = w.week_start and r.kind = 'race_pass'),
    (select count(*) from rights r where r.week_start = w.week_start and r.kind = 'plus')
  from weeks w
  order by w.week_start;
end;
$$;

comment on function public.admin_platform_weeks(integer, timestamptz) is
  'Tableau de bord (0164) : par semaine, comptes, courses, Plans, questions, actifs, droits ouverts. Totaux, admin et support.';

-- ============================================================
-- 02. Audience et droits en cours
-- ============================================================

create function public.admin_platform_audience(p_now timestamptz default now())
returns table (
  accounts_total bigint,
  accounts_last_7_days bigint,
  beta_testers bigint,
  beta_reservations bigint,
  race_pass_active bigint,
  plus_active bigint,
  organizer_included_active bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.assert_pluka_admin('admin_platform_audience');

  return query
  with open_rights as (
    select en.kind
    from public.entitlements en
    where en.status = 'active'
      and en.starts_at <= p_now
      and (en.ends_at is null or en.ends_at > p_now)
  )
  select
    (select count(*) from public.users),
    (select count(*) from public.users u where u.created_at > p_now - interval '7 days'),
    (select count(distinct g.user_id) from public.beta_access_grants g
     where g.status = 'active' and (g.ends_at is null or g.ends_at > p_now)),
    (select count(*) from private.beta_access_reservations r where r.ends_at > p_now),
    (select count(*) from open_rights where kind = 'race_pass'),
    (select count(*) from open_rights where kind = 'plus'),
    (select count(*) from open_rights where kind = 'organizer_included');
end;
$$;

comment on function public.admin_platform_audience(timestamptz) is
  'Tableau de bord (0164) : comptes, bêta, droits en cours par type. Totaux, admin et support.';

-- ============================================================
-- 03. Éditions qui partent bientôt
-- ============================================================

create function public.admin_upcoming_editions(
  p_days integer default 90,
  p_today date default (now() at time zone 'Europe/Paris')::date
)
returns table (
  edition_id uuid,
  event_id uuid,
  event_name text,
  year integer,
  start_date date,
  end_date date,
  edition_status public.edition_status,
  races_count bigint,
  participations bigint,
  activated bigint,
  with_plan bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 90), 366));
begin
  perform private.assert_pluka_admin('admin_upcoming_editions');

  return query
  select ed.id, ev.id, ev.name::text, ed.year::integer, ed.start_date, ed.end_date, ed.status,
    (select count(*) from public.races r where r.edition_id = ed.id),
    (select count(*) from public.participant_races pr
     join public.races r on r.id = pr.race_id where r.edition_id = ed.id),
    (select count(*) from public.participant_races pr
     join public.races r on r.id = pr.race_id
     where r.edition_id = ed.id and pr.user_id is not null),
    (select count(distinct pr.id) from public.participant_races pr
     join public.races r on r.id = pr.race_id
     join public.race_plans rp on rp.participant_race_id = pr.id
     where r.edition_id = ed.id)
  from public.editions ed
  join public.events ev on ev.id = ed.event_id
  where coalesce(ed.end_date, ed.start_date) >= p_today
    and ed.start_date <= p_today + v_days
    and ed.status not in ('cancelled', 'archived')
  order by ed.start_date, ev.name;
end;
$$;

comment on function public.admin_upcoming_editions(integer, date) is
  'Tableau de bord (0164) : éditions à venir, épreuves, inscrits, activés, avec un Plan. Totaux, admin et support.';

-- ============================================================
-- 04. Droits
-- ============================================================

revoke all on function public.admin_platform_weeks(integer, timestamptz) from public, anon;
revoke all on function public.admin_platform_audience(timestamptz) from public, anon;
revoke all on function public.admin_upcoming_editions(integer, date) from public, anon;
grant execute on function public.admin_platform_weeks(integer, timestamptz) to authenticated;
grant execute on function public.admin_platform_audience(timestamptz) to authenticated;
grant execute on function public.admin_upcoming_editions(integer, date) to authenticated;

-- Reprend la liste de 0163, plus les trois lectures : des totaux, comme
-- `admin_platform_counters`, que le support lit déjà.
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
    'admin_list_audit',
    'admin_user_beta_usage',
    'admin_platform_weeks',
    'admin_platform_audience',
    'admin_upcoming_editions'
  ];
$$;

commit;
