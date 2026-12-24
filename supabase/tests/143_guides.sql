-- PLUKA — Guides administrables
-- Référence : migration 0178 · 01_ARCHITECTURE §4.1 · 03_PRIVACY_RLS §18.2 · AGENTS §53, §91
--
-- 1. La table ne se lit ni ne s'écrit directement, même connecté.
-- 2. Le site (anon) ne lit que les guides publiés, jamais un brouillon ni son texte.
-- 3. Seul un administrateur PLUKA écrit, publie, dépublie, supprime ; chaque
--    écriture se journalise.
-- 4. L'adresse se fige à la première publication ; un guide du code ne se
--    modifie ni ne s'efface ; un guide publié ne s'efface pas.

begin;

create extension if not exists pgtap;

select plan(26);

\ir _personas.psql

create temporary table t_ids (key text primary key, id uuid);
grant all on t_ids to authenticated, anon;
insert into t_ids select 'sacs', id from public.guides where slug = 'sacs-ultra-trail';

-- ============================================================
-- Un coureur, un organisateur : refusés partout
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select is_empty(
  $$ select 1 from public.guides $$,
  'GUIDE-01 — un compte connecté ne lit pas la table'
);

select throws_ok(
  $$ insert into public.guides (slug, source) values ('pirate-guide', 'code') $$,
  '42501', null,
  'GUIDE-02 — ni ne l''écrit'
);

select throws_ok(
  $$ select public.admin_save_guide(null, 'guide-pirate', 'Un titre assez long', 'Un h1 assez long',
       repeat('d', 60), '{"type":"doc","content":[]}'::jsonb, null, null) $$,
  '42501', null,
  'GUIDE-03 — un coureur ne crée pas de guide'
);

select throws_ok(
  $$ select * from public.admin_list_guides() $$,
  '42501', null,
  'GUIDE-04 — ni ne liste les brouillons'
);

reset role;
select pg_temp.act_as('44444444-4444-4444-8444-444444444444');

select throws_ok(
  $$ select public.admin_set_guide_status((select id from t_ids where key = 'sacs'), 'draft') $$,
  '42501', null,
  'GUIDE-05 — un organisateur ne dépublie pas un guide'
);

-- ============================================================
-- L'administrateur écrit
-- ============================================================

reset role;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

insert into t_ids values ('draft', public.admin_save_guide(
  null, 'guide-brouillon-0178', 'Un guide en brouillon', 'Un guide en brouillon, le h1',
  repeat('Une description de guide. ', 3),
  '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Texte secret"}]}]}'::jsonb,
  'La nutrition', '/nutrition'));

insert into t_ids values ('live', public.admin_save_guide(
  null, 'guide-publie-0178', 'Un guide qui sera publié', 'Un guide publié, le h1',
  repeat('Une description de guide. ', 3),
  '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Texte public"}]}]}'::jsonb,
  null, null));

select is(
  (select count(*)::int from public.admin_list_guides() where slug like 'guide-%-0178'),
  2,
  'GUIDE-06 — l''administrateur crée et liste les brouillons'
);

select is(
  public.admin_set_guide_status((select id from t_ids where key = 'live'), 'published'),
  'guide-publie-0178',
  'GUIDE-07 — publier rend le slug'
);

select is(
  (public.admin_get_guide((select id from t_ids where key = 'live'))->>'reviewedOn')::date,
  (now() at time zone 'Europe/Paris')::date,
  'GUIDE-08 — publier pose la date de relecture'
);

select throws_ok(
  format($$ select public.admin_save_guide(%L, 'autre-adresse-0178', 'Un guide qui sera publié',
       'Un guide publié, le h1', repeat('Une description de guide. ', 3),
       '{"type":"doc","content":[]}'::jsonb, null, null) $$, (select id from t_ids where key = 'live')),
  '55000', null,
  'GUIDE-09 — l''adresse d''un guide publié ne change plus'
);

select lives_ok(
  format($$ select public.admin_save_guide(%L, 'guide-publie-0178', 'Un guide publié et corrigé',
       'Un guide publié, le h1', repeat('Une description de guide. ', 3),
       '{"type":"doc","content":[]}'::jsonb, null, null) $$, (select id from t_ids where key = 'live')),
  'GUIDE-10 — son texte, lui, se corrige'
);

select throws_ok(
  format($$ select public.admin_delete_guide(%L) $$, (select id from t_ids where key = 'live')),
  '55000', null,
  'GUIDE-11 — un guide publié ne s''efface pas'
);

select throws_ok(
  $$ select public.admin_save_guide(
       (select id from public.admin_list_guides() where slug = 'sacs-ultra-trail'), 'sacs-ultra-trail',
       'Un titre assez long', 'Un h1 assez long', repeat('d', 60),
       '{"type":"doc","content":[]}'::jsonb, null, null) $$,
  '55000', null,
  'GUIDE-12 — un guide du code ne se modifie pas ici'
);

select throws_ok(
  $$ select public.admin_delete_guide((select id from public.admin_list_guides() where slug = 'sacs-ultra-trail')) $$,
  '55000', null,
  'GUIDE-13 — ni ne s''efface'
);

select is(
  public.admin_set_guide_status((select id from public.admin_list_guides() where slug = 'sacs-ultra-trail'), 'draft'),
  'sacs-ultra-trail',
  'GUIDE-14 — mais il se dépublie'
);

select throws_ok(
  $$ select public.admin_save_guide(null, 'temps-de-passage-trail', 'Un titre assez long',
       'Un h1 assez long', repeat('d', 60), '{"type":"doc","content":[]}'::jsonb, null, null) $$,
  '23505', null,
  'GUIDE-15 — deux guides n''ont jamais la même adresse'
);

select throws_ok(
  $$ select public.admin_save_guide(null, 'Mauvaise Adresse', 'Un titre assez long',
       'Un h1 assez long', repeat('d', 60), '{"type":"doc","content":[]}'::jsonb, null, null) $$,
  '23514', null,
  'GUIDE-16 — une adresse s''écrit en minuscules et tirets'
);

select throws_ok(
  $$ select public.admin_save_guide(null, 'lien-externe-0178', 'Un titre assez long',
       'Un h1 assez long', repeat('d', 60), '{"type":"doc","content":[]}'::jsonb,
       'Ailleurs', 'https://exemple.com') $$,
  '23514', null,
  'GUIDE-17 — la page liée est une page du site'
);

-- ============================================================
-- Le site ne lit que le publié
-- ============================================================

reset role;
select pg_temp.act_as_anon();

select is(
  (select count(*)::int from public.list_published_guides() where slug = 'guide-brouillon-0178'),
  0,
  'GUIDE-18 — un brouillon n''apparaît pas dans la liste du site'
);

select is(
  (select title from public.list_published_guides() where slug = 'guide-publie-0178'),
  'Un guide publié et corrigé',
  'GUIDE-19 — un guide publié y apparaît, corrigé'
);

select is(
  (select status from public.list_published_guides() where slug = 'sacs-ultra-trail'),
  'draft',
  'GUIDE-20 — le site sait qu''un guide du code est dépublié'
);

select is(
  (select title from public.list_published_guides() where slug = 'sacs-ultra-trail'),
  null,
  'GUIDE-21 — sans rien en dire d''autre'
);

select is_empty(
  $$ select 1 from public.get_published_guide('guide-brouillon-0178') $$,
  'GUIDE-22 — le texte d''un brouillon ne sort pas'
);

select is(
  (select body->>'type' from public.get_published_guide('guide-publie-0178')),
  'doc',
  'GUIDE-23 — celui d''un guide publié, si'
);

select throws_ok(
  $$ select * from public.admin_list_guides() $$,
  '42501', null,
  'GUIDE-24 — le site ne lit pas la liste de l''administration'
);

-- ============================================================
-- Suppression et journal
-- ============================================================

reset role;
select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select is(
  public.admin_delete_guide((select id from t_ids where key = 'draft')),
  'guide-brouillon-0178',
  'GUIDE-25 — un brouillon de l''éditeur s''efface'
);

reset role;

select is(
  (select array_agg(action order by id)::text from private.audit_logs
   where entity_table = 'guides' and actor_user_id = '88888888-8888-4888-8888-888888888888'),
  '{guide.create,guide.create,guide.publish,guide.update,guide.unpublish,guide.delete}',
  'GUIDE-26 — chaque écriture se journalise'
);

select * from finish();

rollback;
