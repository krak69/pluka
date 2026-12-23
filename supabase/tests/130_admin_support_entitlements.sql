-- PLUKA — Droits accordés par le support
-- Référence : migration 0161 · docs/04_ENTITLEMENTS.md §22, §69, §70, §95, §96
-- Décision produit du 2026-12-16 : Race Pass d'une course ou le Pass Saison temporaire,
-- toujours avec une date de fin et une raison interne.
--
-- 1. Seul un admin PLUKA accorde, change la fin, révoque ; ni le coureur ni Support.
-- 2. Raison et date future obligatoires ; la course doit être celle du compte.
-- 3. Pas de doublon : une course couverte, un Pass Saison en cours refusent.
-- 4. Seuls les droits `support` se modifient ici.
-- 5. Un droit échu ne bloque plus l'achat suivant : il se clôt à l'insertion.
-- 6. Support relit les courses d'un utilisateur (fiche utilisateur).

begin;

create extension if not exists pgtap;

select plan(28);

\ir _personas.psql

update public.users set platform_role = 'pluka_admin', staff_role = 'support'
where id = '99999999-9999-4999-8999-999999999999';

-- ============================================================
-- Refus : le coureur, Support
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.admin_grant_support_entitlement('11111111-1111-4111-8111-111111111111', 'plus',
       null, now() + interval '30 days', 'geste commercial') $$,
  '42501', null, 'SUPPORT-01 — le coureur ne s''accorde rien');
reset role;

select pg_temp.act_as('99999999-9999-4999-8999-999999999999');
select throws_ok(
  $$ select public.admin_grant_support_entitlement('11111111-1111-4111-8111-111111111111', 'plus',
       null, now() + interval '30 days', 'geste commercial') $$,
  '42501', null, 'SUPPORT-02 — Support n''accorde pas de droit commercial');
select is(
  (select count(*) from public.admin_list_user_participations('11111111-1111-4111-8111-111111111111')),
  1::bigint, 'SUPPORT-03 — Support relit les courses de la fiche utilisateur');
reset role;

-- ============================================================
-- Accorder : validations
-- ============================================================

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select throws_ok(
  $$ select public.admin_grant_support_entitlement('11111111-1111-4111-8111-111111111111', 'plus',
       null, now() + interval '30 days', '   ') $$,
  '22023', null, 'SUPPORT-04 — sans raison interne : refusé');
select throws_ok(
  $$ select public.admin_grant_support_entitlement('11111111-1111-4111-8111-111111111111', 'plus',
       null, now() - interval '1 day', 'geste commercial') $$,
  '22023', null, 'SUPPORT-05 — date de fin passée : refusé');
select throws_ok(
  $$ select public.admin_grant_support_entitlement('22222222-2222-4222-8222-222222222222', 'race_pass',
       'aaaaaaaa-0000-4000-8000-000000000031', now() + interval '30 days', 'erreur de paiement') $$,
  'P0002', null, 'SUPPORT-06 — la course d''un autre compte : refusé');
select throws_ok(
  $$ select public.admin_grant_support_entitlement('11111111-1111-4111-8111-111111111111', 'plus',
       'aaaaaaaa-0000-4000-8000-000000000031', now() + interval '30 days', 'geste commercial') $$,
  '22023', null, 'SUPPORT-07 — Pass Saison ne vise pas de course');
select throws_ok(
  $$ select public.admin_grant_support_entitlement('11111111-1111-4111-8111-111111111111', 'organizer_included',
       'aaaaaaaa-0000-4000-8000-000000000031', now() + interval '30 days', 'geste commercial') $$,
  '22023', null, 'SUPPORT-08 — seules deux natures : Race Pass ou le Pass Saison');

-- ============================================================
-- Accorder : Race Pass, puis Pass Saison
-- ============================================================

select lives_ok(
  $$ select public.admin_grant_support_entitlement('11111111-1111-4111-8111-111111111111', 'race_pass',
       'aaaaaaaa-0000-4000-8000-000000000031', now() + interval '30 days', 'paiement perdu, ticket 42') $$,
  'SUPPORT-09 — admin : Race Pass accordé sur la course du coureur');
select throws_ok(
  $$ select public.admin_grant_support_entitlement('11111111-1111-4111-8111-111111111111', 'race_pass',
       'aaaaaaaa-0000-4000-8000-000000000031', now() + interval '30 days', 'doublon') $$,
  '23505', null, 'SUPPORT-10 — course déjà couverte : pas de second Race Pass');
select lives_ok(
  $$ select public.admin_grant_support_entitlement('11111111-1111-4111-8111-111111111111', 'plus',
       null, now() + interval '60 days', 'testeur partenaire') $$,
  'SUPPORT-11 — admin : Pass Saison temporaire accordé');
select throws_ok(
  $$ select public.admin_grant_support_entitlement('11111111-1111-4111-8111-111111111111', 'plus',
       null, now() + interval '60 days', 'doublon') $$,
  '23505', null, 'SUPPORT-12 — Pass Saison déjà en cours : refusé');
reset role;

select is(
  (select row(source::text, grant_reason, granted_by_user_id::text)::text from public.entitlements
   where kind = 'race_pass' and participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'),
  row('support', 'paiement perdu, ticket 42', '88888888-8888-4888-8888-888888888888')::text,
  'SUPPORT-13 — source support, raison et auteur enregistrés');
select is(
  (select count(*) from private.audit_logs
   where action = 'entitlement.support_grant'
     and entity_id in (select id from public.entitlements where source = 'support')),
  2::bigint, 'SUPPORT-14 — chaque droit accordé est au journal');
select is(
  (select count(*) from private.audit_logs
   where action like 'entitlement.%' and after_data::text like '%ticket 42%'),
  0::bigint, 'SUPPORT-15 — la raison reste sur le droit, pas dans le journal');

select set_config('test.race_pass',
  (select id::text from public.entitlements where source = 'support' and kind = 'race_pass'), false);
select set_config('test.plus',
  (select id::text from public.entitlements where source = 'support' and kind = 'plus'), false);

-- ============================================================
-- Changer la fin, révoquer
-- ============================================================

select pg_temp.act_as('99999999-9999-4999-8999-999999999999');
select throws_ok(
  $$ select public.admin_set_support_entitlement_end(current_setting('test.plus')::uuid,
       now() + interval '90 days') $$,
  '42501', null, 'SUPPORT-16 — Support ne prolonge pas');
select throws_ok(
  $$ select public.admin_revoke_support_entitlement(current_setting('test.plus')::uuid, 'non') $$,
  '42501', null, 'SUPPORT-17 — Support ne révoque pas');
reset role;

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select lives_ok(
  $$ select public.admin_set_support_entitlement_end(current_setting('test.plus')::uuid,
       now() + interval '90 days') $$,
  'SUPPORT-18 — admin : prolonge un droit support');
select throws_ok(
  $$ select public.admin_set_support_entitlement_end(current_setting('test.plus')::uuid,
       now() - interval '1 hour') $$,
  '22023', null, 'SUPPORT-19 — nouvelle fin passée : refusée');
select throws_ok(
  $$ select public.admin_revoke_support_entitlement(current_setting('test.plus')::uuid, '') $$,
  '22023', null, 'SUPPORT-20 — révoquer sans raison : refusé');
select lives_ok(
  $$ select public.admin_revoke_support_entitlement(current_setting('test.plus')::uuid,
       'accordé au mauvais compte') $$,
  'SUPPORT-21 — admin : révoque avec une raison');
select throws_ok(
  $$ select public.admin_revoke_support_entitlement(current_setting('test.plus')::uuid, 'encore') $$,
  '55000', null, 'SUPPORT-22 — un droit révoqué ne se révoque pas deux fois');
reset role;

select is(
  (select row(status::text, revoke_reason, revoked_by_user_id::text,
              ends_at > now() + interval '80 days')::text
   from public.entitlements where id = current_setting('test.plus')::uuid),
  row('revoked', 'accordé au mauvais compte', '88888888-8888-4888-8888-888888888888', true)::text,
  'SUPPORT-23 — révocation datée, motivée, signée ; la prolongation avait pris');

-- Un droit acheté ne se modifie pas d'ici.
insert into public.entitlements (kind, source, status, scope_type, user_id)
values ('plus', 'purchase', 'active', 'global', '22222222-2222-4222-8222-222222222222');
select set_config('test.purchase',
  (select id::text from public.entitlements where source = 'purchase'
     and user_id = '22222222-2222-4222-8222-222222222222'), false);

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select throws_ok(
  $$ select public.admin_revoke_support_entitlement(current_setting('test.purchase')::uuid,
       'remboursé') $$,
  '55000', null, 'SUPPORT-24 — un droit acheté ne se révoque pas ici');
reset role;

-- ============================================================
-- Échéance : un droit échu cède la place
-- ============================================================

update public.entitlements
set starts_at = now() - interval '10 days', ends_at = now() - interval '1 day'
where id = current_setting('test.race_pass')::uuid;

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select is(
  (select e ->> 'status'
   from public.admin_get_user('11111111-1111-4111-8111-111111111111') u,
        jsonb_array_elements(u.entitlements_detail) e
   where e ->> 'id' = current_setting('test.race_pass')),
  'expired', 'SUPPORT-25 — la fiche dit « échu » à l''échéance');
select throws_ok(
  $$ select public.admin_set_support_entitlement_end(current_setting('test.race_pass')::uuid,
       now() + interval '30 days') $$,
  '55000', null, 'SUPPORT-26 — un droit échu ne se prolonge pas : on en accorde un nouveau');
reset role;

-- Le webhook d'achat (0088) insère avec `on conflict do nothing`.
insert into public.entitlements
  (kind, source, status, scope_type, user_id, participant_race_id)
values
  ('race_pass', 'purchase', 'active', 'participant_race', '11111111-1111-4111-8111-111111111111',
   'aaaaaaaa-0000-4000-8000-000000000031')
on conflict do nothing;

select is(
  (select string_agg(source::text || ':' || status::text, ',' order by source::text)
   from public.entitlements
   where kind = 'race_pass' and participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'),
  'purchase:active,support:expired',
  'SUPPORT-27 — l''achat après un Race Pass support échu crée bien le droit');

select throws_ok(
  $$ insert into public.entitlements (kind, source, status, scope_type, user_id, ends_at)
     values ('plus', 'support', 'active', 'global', '22222222-2222-4222-8222-222222222222',
             now() + interval '1 day') $$,
  '23514', null, 'SUPPORT-28 — le schéma refuse un droit support sans raison');

select * from finish();
rollback;
