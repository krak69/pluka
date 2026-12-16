-- PLUKA — Tableau de bord de l'administration
-- Référence : migration 0164 · 03_PRIVACY_RLS §104
--
-- 1. Les semaines comptent les étapes et les droits ouverts, semaine par semaine.
-- 2. L'audience compte les comptes, la bêta et les droits en cours.
-- 3. Les éditions à venir portent leurs épreuves, inscrits, activés, Plans.
-- 4. PLUKA admin et support lisent ; un coureur non.

begin;

create extension if not exists pgtap;

select plan(12);

\ir _personas.psql

-- Les fixtures écrivent leurs propres étapes : on part d'une table vide.
delete from private.analytics_events;

update public.users set platform_role = 'pluka_admin', staff_role = 'support'
where id = '99999999-9999-4999-8999-999999999999';

-- Une semaine connue : lundi 7 décembre 2026, heure de Paris.
insert into private.analytics_events (event_name, user_id, created_at) values
  ('account_created', '11111111-1111-4111-8111-111111111111', '2026-12-08 10:00+01'),
  ('plan_generated', '11111111-1111-4111-8111-111111111111', '2026-12-09 10:00+01'),
  ('plan_generated', '22222222-2222-4222-8222-222222222222', '2026-12-10 10:00+01'),
  ('question_asked', '22222222-2222-4222-8222-222222222222', '2026-12-13 23:30+01'),
  -- Lundi suivant à 0 h 30 à Paris : dimanche 23 h 30 UTC, semaine suivante.
  ('question_asked', '22222222-2222-4222-8222-222222222222', '2026-12-14 00:30+01');

-- Les valeurs attendues se lisent avant de changer de rôle : sous un rôle
-- coureur, les règles d'accès filtreraient les tables.
select
  (select count(*) from public.users) as users_total,
  (select count(*) from public.entitlements
   where status = 'active' and starts_at <= now() and (ends_at is null or ends_at > now())) as rights_open,
  (select count(*) from public.entitlements
   where kind = 'race_pass' and status = 'active' and ends_at is null) as race_pass_endless,
  (select min(start_date) from public.editions
   where status not in ('cancelled', 'archived')) as first_start
\gset

-- ============================================================
-- 1. Semaines
-- ============================================================

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select is(
  (select count(*) from public.admin_platform_weeks(3, '2026-12-16 12:00+01')),
  3::bigint,
  'DASH-01 — une ligne par semaine demandée'
);

select is(
  (select array[new_accounts, plans_generated, questions_asked, active_users]
   from public.admin_platform_weeks(3, '2026-12-16 12:00+01')
   where week_start = '2026-12-07'),
  array[1, 2, 1, 2]::bigint[],
  'DASH-02 — la semaine compte comptes, Plans, questions et personnes actives'
);

select is(
  (select questions_asked from public.admin_platform_weeks(3, '2026-12-16 12:00+01')
   where week_start = '2026-12-14'),
  1::bigint,
  'DASH-03 — la semaine se découpe à l''heure de Paris'
);

select is(
  (select max(week_start) from public.admin_platform_weeks(3, '2026-12-16 12:00+01')),
  '2026-12-14'::date,
  'DASH-04 — la dernière ligne est la semaine en cours'
);

-- ============================================================
-- 2. Audience
-- ============================================================

select is(
  (select accounts_total from public.admin_platform_audience()),
  :users_total::bigint,
  'DASH-05 — tous les comptes sont comptés'
);

select is(
  (select race_pass_active + plus_active + organizer_included_active
   from public.admin_platform_audience()),
  :rights_open::bigint,
  'DASH-06 — les droits en cours, par type, font le total des droits ouverts'
);

select is(
  (select race_pass_active from public.admin_platform_audience(now() + interval '20 years')),
  :race_pass_endless::bigint,
  'DASH-07 — un droit échu ne compte plus'
);

-- ============================================================
-- 3. Éditions à venir
-- ============================================================

select ok(
  (select count(*) from public.admin_upcoming_editions(30, :'first_start'::date - 10)) > 0,
  'DASH-08 — les éditions à venir sont listées'
);

select is(
  (select count(*) from public.admin_upcoming_editions(1, '2100-01-01')),
  0::bigint,
  'DASH-09 — une édition passée ou trop lointaine n''y est pas'
);

select ok(
  (select bool_and(activated <= participations and with_plan <= activated)
   from public.admin_upcoming_editions(366, :'first_start'::date)),
  'DASH-10 — activés et Plans ne dépassent jamais les inscrits'
);

-- ============================================================
-- 4. Gardes
-- ============================================================

select pg_temp.act_as('99999999-9999-4999-8999-999999999999');

select lives_ok(
  $$ select * from public.admin_platform_weeks(); select * from public.admin_platform_audience();
     select * from public.admin_upcoming_editions() $$,
  'DASH-11 — le support lit les totaux du tableau de bord'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select * from public.admin_platform_audience() $$,
  '42501', null,
  'DASH-12 — un coureur ne lit pas le tableau de bord'
);

select * from finish();
rollback;
