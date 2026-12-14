-- PLUKA — Le site de l'événement : échéances, dossards, tarif et bénévoles
-- Référence : migration 0159 · docs/features/EVENT_SITE.md §3.1, §5
--
-- 1. Un éditeur enregistre les échéances de l'édition, les dossards et le tarif d'une épreuve,
--    et le bloc bénévoles ; la charge publique les porte.
-- 2. Un appel d'avant 0159 ne vide rien.
-- 3. Une clôture avant l'ouverture, un tarif trop long, un téléphone fantaisiste sont refusés.
-- 4. Un viewer et une autre organisation ne changent rien ; une épreuve d'une autre
--    édition est refusée.
-- 5. La photo des bénévoles se dépose comme le logo.

begin;

create extension if not exists pgtap;

select plan(18);

\ir _personas.psql

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select lives_ok(
  $$ select public.save_event_site('aaaaaaaa-0000-4000-8000-000000000011', null, null, null, '[]',
       'aaaaaaaa-0000-4000-8000-000000000012', null,
       '[{"raceId": "aaaaaaaa-0000-4000-8000-000000000013", "url": null,
          "bibCount": 600, "priceLabel": " 45 € "}]',
       '{"figures": [], "links": {}, "volunteers": {"text": " Rejoignez-nous ",
          "contactName": "Marie", "email": "benevoles@example.org", "phone": "06 12 34 56 78"}}',
       null,
       '{"registrationOpensAt": "2026-01-10T08:00:00Z",
         "registrationClosesAt": "2026-06-10T22:00:00Z",
         "bibPickupStartsAt": "2026-06-19T14:00:00Z"}') $$,
  'ECHEANCES-01 — éditeur : échéances, dossards, tarif et bénévoles s''enregistrent');
reset role;

select is(
  (select registration_opens_at from public.editions where id = 'aaaaaaaa-0000-4000-8000-000000000012'),
  '2026-01-10T08:00:00Z'::timestamptz, 'ECHEANCES-02 — l''ouverture est un instant');
select is(
  (select bib_count || ' · ' || price_label from public.races
   where id = 'aaaaaaaa-0000-4000-8000-000000000013'),
  '600 · 45 €', 'ECHEANCES-03 — dossards et tarif, nettoyés');
select is(
  (select volunteers_text from public.event_sites where event_id = 'aaaaaaaa-0000-4000-8000-000000000011'),
  'Rejoignez-nous', 'ECHEANCES-04 — le texte des bénévoles est nettoyé');

-- Un appel d'avant 0159 : ni calendrier, ni bénévoles, ni dossards.
select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select lives_ok(
  $$ select public.save_event_site('aaaaaaaa-0000-4000-8000-000000000011', null, null, null, '[]',
       'aaaaaaaa-0000-4000-8000-000000000012', null,
       '[{"raceId": "aaaaaaaa-0000-4000-8000-000000000013", "url": null}]',
       '{"figures": [], "links": {}}') $$,
  'ECHEANCES-05 — un appel d''avant 0159 passe');
reset role;

select is(
  (select (e.bib_pickup_starts_at is not null) and (r.bib_count = 600) and (s.volunteers_email is not null)
   from public.editions e, public.races r, public.event_sites s
   where e.id = 'aaaaaaaa-0000-4000-8000-000000000012'
     and r.id = 'aaaaaaaa-0000-4000-8000-000000000013'
     and s.event_id = 'aaaaaaaa-0000-4000-8000-000000000011'),
  true, 'ECHEANCES-06 — et ne vide ni les échéances, ni les dossards, ni les bénévoles');

select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select public.save_event_site('aaaaaaaa-0000-4000-8000-000000000011', null, null, null, '[]',
       'aaaaaaaa-0000-4000-8000-000000000012', null, null, null, null,
       '{"registrationOpensAt": "2026-06-10T08:00:00Z", "registrationClosesAt": "2026-01-10T08:00:00Z"}') $$,
  '23514', null, 'ECHEANCES-07 — une clôture avant l''ouverture est refusée');
select throws_ok(
  $$ select public.save_event_site('aaaaaaaa-0000-4000-8000-000000000011', null, null, null, '[]',
       'aaaaaaaa-0000-4000-8000-000000000012', null,
       '[{"raceId": "aaaaaaaa-0000-4000-8000-000000000013", "url": null, "bibCount": 600,
          "priceLabel": "un tarif beaucoup trop long pour tenir sur une carte"}]') $$,
  '23514', null, 'ECHEANCES-08 — un tarif de plus de 40 caractères est refusé');
select throws_ok(
  $$ select public.save_event_site('aaaaaaaa-0000-4000-8000-000000000011', null, null, null, '[]',
       null, null, null,
       '{"figures": [], "links": {}, "volunteers": {"text": "Venez", "phone": "<script>"}}') $$,
  '23514', null, 'ECHEANCES-09 — un téléphone fantaisiste est refusé');
select throws_ok(
  $$ select public.save_event_site('aaaaaaaa-0000-4000-8000-000000000011', null, null, null, '[]',
       null, null, null, null, null, '{"registrationOpensAt": "2026-01-10T08:00:00Z"}') $$,
  '22023', null, 'ECHEANCES-10 — un calendrier sans édition est refusé');
select throws_ok(
  $$ select public.save_event_site('aaaaaaaa-0000-4000-8000-000000000011', null, null, null, '[]',
       'aaaaaaaa-0000-4000-8000-000000000012', null,
       '[{"raceId": "bbbbbbbb-0000-4000-8000-000000000013", "url": null, "bibCount": 1}]') $$,
  '22023', null, 'ECHEANCES-11 — une épreuve d''une autre édition est refusée');
select lives_ok(
  $$ select public.set_event_site_image('aaaaaaaa-0000-4000-8000-000000000011', 'volunteers',
       'aaaaaaaa-0000-4000-8000-000000000011/volunteers-1.webp') $$,
  'ECHEANCES-12 — la photo des bénévoles se dépose');
reset role;

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select throws_ok(
  $$ select public.save_event_site('aaaaaaaa-0000-4000-8000-000000000011', null, null, null, '[]',
       'aaaaaaaa-0000-4000-8000-000000000012', null, null, null, null,
       '{"registrationOpensAt": null, "registrationClosesAt": null, "bibPickupStartsAt": null}') $$,
  '42501', null, 'ECHEANCES-13 — viewer : refusé');
reset role;

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.set_event_site_image('aaaaaaaa-0000-4000-8000-000000000011', 'volunteers', null) $$,
  '42501', null, 'ECHEANCES-14 — une autre organisation ne retire pas la photo');
reset role;

update public.event_sites set status = 'published', published_at = now()
where event_id = 'aaaaaaaa-0000-4000-8000-000000000011';

select pg_temp.act_as_anon();
select is(
  (public.event_site_public('trail-de-test') -> 'edition' ->> 'registrationClosesAt')::timestamptz,
  '2026-06-10T22:00:00Z'::timestamptz, 'ECHEANCES-15 — la charge publique porte les échéances');
select is(
  (select r ->> 'priceLabel' from jsonb_array_elements(public.event_site_public('trail-de-test') -> 'races') r
   where r ->> 'slug' = '80k'),
  '45 €', 'ECHEANCES-16 — la charge publique porte le tarif');
select is(
  public.event_site_public('trail-de-test') -> 'volunteers' ->> 'photoPath',
  'aaaaaaaa-0000-4000-8000-000000000011/volunteers-1.webp',
  'ECHEANCES-17 — la charge publique porte le bloc bénévoles et sa photo');
reset role;

update public.event_sites set volunteers_text = null
where event_id = 'aaaaaaaa-0000-4000-8000-000000000011';

select pg_temp.act_as_anon();
select is(
  public.event_site_public('trail-de-test') -> 'volunteers', 'null'::jsonb,
  'ECHEANCES-18 — sans texte, pas de bloc bénévoles');
reset role;

select * from finish();
rollback;
