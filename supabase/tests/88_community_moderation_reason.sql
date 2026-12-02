-- PLUKA — Le motif d'un masquage
-- Référence : migration 0117 · 03_PRIVACY_RLS §55 · DSA art. 17
--
-- 1. Masquer un contenu en ligne demande un motif ; la précision est
--    facultative, nettoyée, bornée.
-- 2. L'auteur et la modération lisent le motif et la précision ; les autres
--    participants ne voient pas le contenu, donc rien de son motif.
-- 3. Le journal garde le motif, jamais la précision.
-- 4. Rétablir efface le motif.
-- 5. Clore les signalements d'un contenu supprimé n'en demande pas.
-- 6. La console PLUKA masque avec le motif du signalement traité.

begin;

create extension if not exists pgtap;

select plan(15);

\ir _personas.psql

update public.users set first_name = 'Alice', last_name = 'dupont'
where id = '11111111-1111-4111-8111-111111111111';
update public.users set first_name = 'Bruno', last_name = null
where id = '22222222-2222-4222-8222-222222222222';

insert into public.participant_races (id, race_id, user_id, status) values
  ('aaaaaaaa-0000-4000-8000-000000000381', 'aaaaaaaa-0000-4000-8000-000000000014',
   '22222222-2222-4222-8222-222222222222', 'active');

-- T1 (Alice) et sa réponse P1 (Bruno) ; T2 (Bruno), signalé par Alice.
insert into public.community_threads (id, edition_id, author_user_id, category, title, body) values
  ('aaaaaaaa-0000-4000-8000-000000000391', 'aaaaaaaa-0000-4000-8000-000000000012',
   '11111111-1111-4111-8111-111111111111', 'race', 'Descente du col', 'Roulant ?'),
  ('aaaaaaaa-0000-4000-8000-000000000393', 'aaaaaaaa-0000-4000-8000-000000000012',
   '22222222-2222-4222-8222-222222222222', 'logistics', 'Navette du matin', 'Qui monte ?');

insert into public.community_posts (id, thread_id, author_user_id, body) values
  ('aaaaaaaa-0000-4000-8000-000000000392', 'aaaaaaaa-0000-4000-8000-000000000391',
   '22222222-2222-4222-8222-222222222222', 'Réponse vexante.');

insert into public.community_reports (id, reporter_user_id, thread_id, post_id, reason) values
  ('aaaaaaaa-0000-4000-8000-000000000397', '11111111-1111-4111-8111-111111111111',
   'aaaaaaaa-0000-4000-8000-000000000393', null, 'privacy');

-- ============================================================
-- 1. Un motif pour masquer
-- ============================================================

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');

select throws_ok(
  $$ select public.hide_community_content(null, 'aaaaaaaa-0000-4000-8000-000000000392') $$,
  '22023', 'REASON_REQUIRED',
  'masquer un contenu en ligne sans motif : refusé'
);

select throws_ok(
  format(
    $f$ select public.hide_community_content('aaaaaaaa-0000-4000-8000-000000000391', null, 'other', %L) $f$,
    repeat('x', 501)
  ),
  '22023', 'NOTE_TOO_LONG',
  'une précision de plus de 500 caractères : refusée'
);

select is(
  public.hide_community_content(
    null, 'aaaaaaaa-0000-4000-8000-000000000392', 'abuse', '  Propos blessants envers un bénévole.  '
  ),
  0,
  'l''owner masque la réponse avec un motif et une précision'
);

reset role;
select results_eq(
  $$ select status::text, hidden_reason::text, hidden_note
     from public.community_posts where id = 'aaaaaaaa-0000-4000-8000-000000000392' $$,
  $$ values ('hidden'::text, 'abuse'::text, 'Propos blessants envers un bénévole.'::text) $$,
  'le motif est gardé, la précision nettoyée'
);

-- ============================================================
-- 2. Qui lit le motif
-- ============================================================

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');
select results_eq(
  $$ select p ->> 'status', p ->> 'hiddenReason', p ->> 'hiddenNote'
     from jsonb_array_elements(
       public.community_thread_read('aaaaaaaa-0000-4000-8000-000000000391') -> 'posts'
     ) p $$,
  $$ values ('hidden'::text, 'abuse'::text, 'Propos blessants envers un bénévole.'::text) $$,
  'son auteur lit le motif et la précision de sa réponse masquée'
);

reset role;
select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select is(
  public.community_thread_read('aaaaaaaa-0000-4000-8000-000000000391')::text
    ~ 'bénévole|abuse',
  false,
  'un autre participant ne voit ni la réponse masquée, ni son motif'
);

reset role;
select pg_temp.act_as('44444444-4444-4444-8444-444444444444');
select is(
  (select p ->> 'hiddenReason'
   from jsonb_array_elements(
     public.community_thread_read('aaaaaaaa-0000-4000-8000-000000000391') -> 'posts'
   ) p),
  'abuse',
  'la modération lit le motif dans la discussion'
);
select results_eq(
  $$ select h ->> 'hiddenReason', h ->> 'hiddenNote'
     from jsonb_array_elements(
       public.community_moderation_queue('aaaaaaaa-0000-4000-8000-000000000012') -> 'hidden'
     ) h $$,
  $$ values ('abuse'::text, 'Propos blessants envers un bénévole.'::text) $$,
  'et dans la file, parmi les contenus masqués'
);

-- ============================================================
-- 3. Le journal : le motif, pas la précision
-- ============================================================

reset role;
select results_eq(
  $$ select after_data ->> 'reason', after_data::text ~ 'bénévole'
     from private.audit_logs
     where entity_id = 'aaaaaaaa-0000-4000-8000-000000000392' and action = 'community.hide' $$,
  $$ values ('abuse'::text, false) $$,
  'l''entrée d''audit porte le motif, jamais le texte libre'
);

-- ============================================================
-- 4. Rétablir efface le motif
-- ============================================================

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select lives_ok(
  $$ select public.restore_community_content(null, 'aaaaaaaa-0000-4000-8000-000000000392') $$,
  'l''owner rétablit la réponse'
);

reset role;
select results_eq(
  $$ select status::text, hidden_reason is null, hidden_note is null
     from public.community_posts where id = 'aaaaaaaa-0000-4000-8000-000000000392' $$,
  $$ values ('published'::text, true, true) $$,
  'rétablie, elle n''a plus de motif'
);

-- ============================================================
-- 5. Un contenu supprimé : clore sans motif
-- ============================================================

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');
select lives_ok(
  $$ select public.delete_community_content('aaaaaaaa-0000-4000-8000-000000000393', null) $$,
  'Bruno supprime son sujet signalé'
);

reset role;
select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select is(
  public.hide_community_content('aaaaaaaa-0000-4000-8000-000000000393', null),
  1,
  'clore les signalements d''un contenu supprimé ne demande pas de motif'
);

-- ============================================================
-- 6. La console PLUKA
-- ============================================================

reset role;
insert into public.community_reports (id, reporter_user_id, thread_id, post_id, reason) values
  ('aaaaaaaa-0000-4000-8000-000000000398', '22222222-2222-4222-8222-222222222222',
   'aaaaaaaa-0000-4000-8000-000000000391', null, 'spam');

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');
select is(
  public.admin_hide_reported_content('aaaaaaaa-0000-4000-8000-000000000398'),
  1,
  'l''admin PLUKA masque le sujet signalé depuis sa console'
);

reset role;
select results_eq(
  $$ select status::text, hidden_reason::text, hidden_note is null
     from public.community_threads where id = 'aaaaaaaa-0000-4000-8000-000000000391' $$,
  $$ values ('hidden'::text, 'spam'::text, true) $$,
  'avec le motif du signalement traité'
);

select * from finish();
rollback;
