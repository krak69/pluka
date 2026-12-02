-- PLUKA — Prévenir l'auteur d'un contenu masqué, et borner la Communauté
-- Référence : migration 0119 · 03_PRIVACY_RLS §55, §93 · DSA art. 17
--
-- 1. Masquer un contenu en ligne ouvre un avis à son auteur et un événement
--    outbox, sans texte libre ; garder en ligne, rétablir, clore ne le font
--    pas ; un auteur au compte supprimé n'a pas d'avis.
-- 2. Le worker réclame l'avis : l'adresse, le motif, la précision, un extrait ;
--    un contenu rétabli avant l'envoi l'annule ; envoyé, il ne repart pas.
-- 3. Seul `service_role` réclame.
-- 4. La purge efface la Communauté d'une édition finie depuis 12 mois, et
--    garde celle d'une édition plus récente.

begin;

create extension if not exists pgtap;

select plan(16);

\ir _personas.psql

update public.users set first_name = 'Bruno' where id = '22222222-2222-4222-8222-222222222222';

insert into public.participant_races (id, race_id, user_id, status) values
  ('aaaaaaaa-0000-4000-8000-000000000581', 'aaaaaaaa-0000-4000-8000-000000000014',
   '22222222-2222-4222-8222-222222222222', 'active');

-- T1 (Alice) et sa réponse P1 (Bruno) ; T2 (Bruno) ; T3 sans auteur (compte supprimé).
insert into public.community_threads (id, edition_id, author_user_id, category, title, body) values
  ('aaaaaaaa-0000-4000-8000-000000000591', 'aaaaaaaa-0000-4000-8000-000000000012',
   '11111111-1111-4111-8111-111111111111', 'race', 'Descente du col', 'Roulant ?'),
  ('aaaaaaaa-0000-4000-8000-000000000593', 'aaaaaaaa-0000-4000-8000-000000000012',
   '22222222-2222-4222-8222-222222222222', 'logistics', 'Navette du matin', 'Qui monte ?'),
  ('aaaaaaaa-0000-4000-8000-000000000594', 'aaaaaaaa-0000-4000-8000-000000000012',
   null, 'other', 'Sujet orphelin', 'Sans auteur.');

insert into public.community_posts (id, thread_id, author_user_id, body) values
  ('aaaaaaaa-0000-4000-8000-000000000592', 'aaaaaaaa-0000-4000-8000-000000000591',
   '22222222-2222-4222-8222-222222222222', 'Achetez mes **bâtons** sur ma boutique.');

-- Chez Org B, une édition plus récente : sa Communauté reste.
insert into auth.users (id, email) values
  ('12121212-1212-4121-8121-121212121212', 'runner-c@test.pluka');
insert into public.community_threads (id, edition_id, author_user_id, category, title, body) values
  ('bbbbbbbb-0000-4000-8000-000000000591', 'bbbbbbbb-0000-4000-8000-000000000012',
   '12121212-1212-4121-8121-121212121212', 'other', 'Chez Org B', '');

-- ============================================================
-- 1. Masquer ouvre un avis
-- ============================================================

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select lives_ok(
  $$ select public.hide_community_content(
       null, 'aaaaaaaa-0000-4000-8000-000000000592', 'spam', 'Publicité pour une boutique.') $$,
  'l''owner masque la réponse de Bruno'
);
select lives_ok(
  $$ select public.hide_community_content('aaaaaaaa-0000-4000-8000-000000000594', null, 'other') $$,
  'et un sujet dont l''auteur a supprimé son compte'
);
select lives_ok(
  $$ select public.keep_community_content('aaaaaaaa-0000-4000-8000-000000000593', null) $$,
  'garder en ligne un autre sujet ne change rien à son contenu'
);

reset role;
select results_eq(
  $$ select n.user_id, n.thread_id, n.post_id, n.status
     from private.community_moderation_notices n order by n.created_at $$,
  $$ values ('22222222-2222-4222-8222-222222222222'::uuid,
             'aaaaaaaa-0000-4000-8000-000000000591'::uuid,
             'aaaaaaaa-0000-4000-8000-000000000592'::uuid, 'pending'::text) $$,
  'un seul avis : à Bruno, pour sa réponse ; aucun pour un auteur disparu'
);

select results_eq(
  $$ select o.event_type, o.payload ? 'communityNoticeId', o.payload::text ~ 'boutique|spam'
     from private.outbox_events o where o.event_type = 'email.community_hidden' $$,
  $$ values ('email.community_hidden'::text, true, false) $$,
  'l''événement ne porte que l''avis : ni motif, ni précision, ni texte'
);

-- ============================================================
-- 2. Le worker réclame, envoie, clôt
-- ============================================================

-- Le worker ne lit pas `private` : l'identifiant de l'avis lui arrive par la file.
select id as notice_post from private.community_moderation_notices limit 1 \gset

set local role service_role;
select results_eq(
  format(
    $f$ select sendable, recipient_email, first_name, kind, thread_title, reason::text, note,
              excerpt ~ 'bâtons', attempt
        from public.worker_claim_community_notice(%L) $f$,
    :'notice_post'
  ),
  $$ values (true, 'runner-b@test.pluka'::text, 'Bruno'::text, 'post'::text,
             'Descente du col'::text, 'spam'::text, 'Publicité pour une boutique.'::text, true, 1) $$,
  'le worker lit l''adresse, le motif, la précision et un extrait au moment d''envoyer'
);
select lives_ok(
  format($f$ select public.worker_complete_community_notice(%L) $f$, :'notice_post'),
  'l''envoi se clôt'
);
select is(
  (select sendable from public.worker_claim_community_notice(:'notice_post')),
  false,
  'envoyé, il ne repart pas'
);

reset role;
select is(
  (select status from private.community_moderation_notices limit 1),
  'sent',
  'l''avis est marqué envoyé'
);

-- Un second masquage, rétabli avant l'envoi : l'avis s'annule.
select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select lives_ok(
  $$ select public.hide_community_content('aaaaaaaa-0000-4000-8000-000000000593', null, 'other') $$,
  'l''owner masque le sujet de Bruno'
);
select lives_ok(
  $$ select public.restore_community_content('aaaaaaaa-0000-4000-8000-000000000593', null) $$,
  'puis le rétablit avant que le worker passe'
);

reset role;
select id as notice_thread from private.community_moderation_notices
where thread_id = 'aaaaaaaa-0000-4000-8000-000000000593' \gset

set local role service_role;
select is(
  (select sendable from public.worker_claim_community_notice(:'notice_thread')),
  false,
  'le worker ne prévient pas d''un masquage levé'
);

reset role;
select is(
  (select status from private.community_moderation_notices
   where thread_id = 'aaaaaaaa-0000-4000-8000-000000000593'),
  'cancelled',
  'l''avis est annulé'
);

-- ============================================================
-- 3. Seul le worker réclame
-- ============================================================

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select * from public.worker_claim_community_notice(
       'aaaaaaaa-0000-4000-8000-000000000999') $$,
  '42501', null,
  'un compte connecté ne réclame pas un avis'
);

-- ============================================================
-- 4. La purge : 12 mois après l'édition
-- ============================================================

reset role;
select is(
  (private.purge_expired_data('2027-07-01T00:00:00Z') ->> 'communityThreads')::int,
  3,
  'un an après l''édition du 20 juin 2026, ses trois sujets sont effacés'
);
select results_eq(
  $$ select
       (select count(*) from public.community_threads
        where edition_id = 'aaaaaaaa-0000-4000-8000-000000000012'),
       (select count(*) from public.community_posts
        where thread_id = 'aaaaaaaa-0000-4000-8000-000000000591'),
       (select count(*) from private.community_moderation_notices
        where thread_id in ('aaaaaaaa-0000-4000-8000-000000000591',
                            'aaaaaaaa-0000-4000-8000-000000000593')),
       (select count(*) from public.community_threads
        where id = 'bbbbbbbb-0000-4000-8000-000000000591') $$,
  $$ values (0::bigint, 0::bigint, 0::bigint, 1::bigint) $$,
  'réponses et avis suivent ; l''édition du 4 juillet 2026 garde sa Communauté'
);

select * from finish();
rollback;
