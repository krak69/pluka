-- PLUKA — Canal B retiré : l'option PLUKA vendue à l'inscription n'existe plus
-- Référence : migrations 0085, 0086, 0176 · docs/GRILLE_COMMERCIALE_2026-12-16.md §1, §3
--
-- 1. Le canal ne s'ouvre plus : ni par l'organisation, ni par PLUKA.
-- 2. Un fichier avec l'option n'enregistre aucune vente et n'accorde aucun Race Pass.
-- 3. Le Pass Édition reste possible sur l'édition.
-- 4. Ce qui reste de 0086 est fermé côté serveur.

begin;

create extension if not exists pgtap;

select plan(10);

\ir _personas.psql

-- Un import en admin de l'organisation : (e-mail, référence, date d'inscription).
create function pg_temp.import_sales(p_lines jsonb) returns uuid
language plpgsql as $$
declare
  v_id uuid;
begin
  v_id := public.create_participant_import('aaaaaaaa-0000-4000-8000-000000000012', 'ventes.csv',
    '["Email"]', (select jsonb_agg(jsonb_build_object('Email', l ->> 0)) from jsonb_array_elements(p_lines) l));
  perform public.validate_participant_import(v_id, '{}', (
    select jsonb_agg(jsonb_build_object('rowNumber', n, 'status', 'valid', 'mapped',
      jsonb_strip_nulls(jsonb_build_object(
        'raceId', 'aaaaaaaa-0000-4000-8000-000000000013', 'email', l ->> 0,
        'firstName', 'Camille', 'lastName', 'Durand',
        'partnerSale', 'yes', 'externalReference', l ->> 1, 'registeredOn', l ->> 2))))
    from jsonb_array_elements(p_lines) with ordinality as t(l, n)));
  return v_id;
end;
$$;

create function pg_temp.race_passes(p_participant uuid) returns integer language sql as $$
  select count(*)::integer from public.entitlements
  where participant_race_id = p_participant and kind = 'race_pass' and status = 'active'
$$;

-- Runner A est déjà sur PLUKA, et l'organisation le connaît par son adresse.
update public.participant_races set invite_email = 'runner-a@test.pluka'
where id = 'aaaaaaaa-0000-4000-8000-000000000031';

-- ============================================================
-- 1. Le canal ne s'ouvre plus
-- ============================================================

select is(
  (select count(*)::integer from public.editions where partner_sales_enabled),
  0, 'PS-01 — aucune édition n''a le canal ouvert');
select hasnt_function('public', 'admin_set_edition_partner_sales', array['uuid', 'boolean'],
  'PS-02 — la fonction d''ouverture n''existe plus');

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ update public.editions set partner_sales_enabled = true
     where id = 'aaaaaaaa-0000-4000-8000-000000000012' $$,
  '42501', null, 'PS-03 — le propriétaire de l''organisation ne l''ouvre pas');
reset role;

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select throws_ok(
  $$ update public.editions set partner_sales_enabled = true
     where id = 'aaaaaaaa-0000-4000-8000-000000000012' $$,
  '23514', null, 'PS-04 — même PLUKA ne le rouvre pas : la contrainte le refuse');
reset role;

-- ============================================================
-- 2. Un fichier avec l'option
-- ============================================================

select pg_temp.act_as('44444444-4444-4444-8444-444444444444');
select pg_temp.import_sales('[["runner-a@test.pluka", "CMD-A"], ["acheteur@test.pluka", "CMD-B"]]')
  as sales_import \gset
select is(
  public.get_participant_import(:'sales_import') -> 'partnerSales' ->> 'open', 'false',
  'PS-05 — la vérification sait le canal fermé');
select is(
  public.commit_participant_import(:'sales_import') ->> 'partnerSales', '0',
  'PS-06 — l''import n''enregistre aucune vente');
reset role;

select is(pg_temp.race_passes('aaaaaaaa-0000-4000-8000-000000000031'), 0,
  'PS-07 — un coureur déjà sur PLUKA ne reçoit aucun Race Pass de l''import');
select is(
  (select count(*)::integer from public.partner_sale_lines
   where organization_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  0, 'PS-08 — aucune ligne de vente n''est créée');

-- ============================================================
-- 3. Le Pass Édition reste possible
-- ============================================================

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select lives_ok(
  $$ select public.admin_set_edition_participants_included('aaaaaaaa-0000-4000-8000-000000000012', true) $$,
  'PS-09 — PLUKA active le Pass Édition sur l''édition');
reset role;

-- ============================================================
-- 4. Côté serveur
-- ============================================================

select ok(
  not has_table_privilege('authenticated', 'public.partner_sale_lines', 'select'),
  'PS-10 — les lignes de vente gardées pour l''historique ne se lisent pas directement');

select * from finish();
rollback;
