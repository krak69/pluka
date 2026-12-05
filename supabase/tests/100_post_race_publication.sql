-- PLUKA — Partager son bilan
-- Référence : migration 0129 · 00_PRODUCT_SPEC §21, §23 · 03_PRIVACY_RLS §54, §57, §93
--
-- 1. Le coureur publie un retour tiré de son bilan, une fois ; jamais sa note privée.
-- 2. Sans prénom : « Participant · <course> · édition <année> », sans photo,
--    jusque dans ses propres réponses.
-- 3. L'édition suivante du même événement lit le retour seul, le dit utile,
--    le signale, n'y répond pas ; un autre sujet de l'édition passée, non.
-- 4. Une autre organisation ne lit rien. Aucune écriture directe.
-- 5. L'effacement à 12 mois garde le retour publié, pas ses réponses.
-- 6. Retirer le retour, ou supprimer le bilan, le retire de partout.

begin;

create extension if not exists pgtap;

select plan(25);

\ir _personas.psql

-- Runner A (Alice Dupont) a fini le 80K 2026 ; son bilan est celui des personas.
-- Runner B court « Test privé » en 2026. Runner C court le 80K 2027 du même
-- événement. Runner E court chez Org B.
insert into auth.users (id, email) values
  ('12121212-1212-4121-8121-121212121212', 'runner-c@test.pluka'),
  ('14141414-1414-4141-8141-141414141414', 'runner-e@test.pluka');

update public.users set first_name = 'Alice', last_name = 'Dupont'
where id = '11111111-1111-4111-8111-111111111111';

update public.post_race_reviews
set actual_duration_seconds = 37800, overall_feeling = 'good', plan_accuracy = 'realistic',
    change_text = 'Partir moins vite.'
where id = 'aaaaaaaa-0000-4000-8000-000000000131';

insert into public.editions (id, event_id, year, slug, start_date, status) values
  ('aaaaaaaa-0000-4000-8000-0000000001e7', 'aaaaaaaa-0000-4000-8000-000000000011',
   2027, 'trail-de-test-2027', '2027-06-19', 'published');

insert into public.races
  (id, edition_id, name, slug, distance_km, start_datetime, timezone, status, public_visibility)
values
  ('aaaaaaaa-0000-4000-8000-0000000001e8', 'aaaaaaaa-0000-4000-8000-0000000001e7',
   '80K', '80k', 80, '2027-06-19T04:00:00Z', 'Europe/Paris', 'published', 'public');

insert into public.participant_races (id, race_id, user_id, status) values
  ('aaaaaaaa-0000-4000-8000-0000000001b1', 'aaaaaaaa-0000-4000-8000-000000000014',
   '22222222-2222-4222-8222-222222222222', 'active'),
  ('aaaaaaaa-0000-4000-8000-0000000001c1', 'aaaaaaaa-0000-4000-8000-0000000001e8',
   '12121212-1212-4121-8121-121212121212', 'active'),
  ('bbbbbbbb-0000-4000-8000-0000000001e1', 'bbbbbbbb-0000-4000-8000-000000000013',
   '14141414-1414-4141-8141-141414141414', 'active');

-- ============================================================
-- 1. Publier
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select lives_ok(
  $$ select public.publish_post_race_review(
       'aaaaaaaa-0000-4000-8000-000000000031', 'Mon 80K 2026', '  Gardez des forces pour le col.  ',
       false, true, true, 'aaaaaaaa-0000-4000-8000-000000000022') $$,
  'Runner A publie un retour sans prénom, avec son chrono et « ce que je changerais »'
);

select throws_ok(
  $$ select public.publish_post_race_review(
       'aaaaaaaa-0000-4000-8000-000000000031', 'Encore', 'Encore', true, true, true) $$,
  '23505', 'ALREADY_PUBLISHED',
  'un second retour sur la même course : refusé'
);

select throws_ok(
  $$ insert into public.post_race_review_publications (review_id, is_published)
     values ('aaaaaaaa-0000-4000-8000-000000000131', true) $$,
  '42501', null,
  'aucune écriture directe dans les publications'
);

reset role;
select set_config('pluka.test_review',
  (select community_thread_id::text from public.post_race_review_publications
   where review_id = 'aaaaaaaa-0000-4000-8000-000000000131'), true);
select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select ok(
  (public.my_post_race_publication('aaaaaaaa-0000-4000-8000-000000000031') ->> 'status') = 'published',
  'le coureur relit sa publication'
);

select ok(
  (public.community_thread_read((
     select community_thread_id from public.post_race_review_publications
     where review_id = 'aaaaaaaa-0000-4000-8000-000000000131')) ->> 'isMine')::boolean,
  'le coureur se reconnaît comme auteur'
);

select lives_ok(
  $$ select public.reply_community_thread(
       (select community_thread_id from public.post_race_review_publications
        where review_id = 'aaaaaaaa-0000-4000-8000-000000000131'),
       'Et prévoyez une frontale de secours.') $$,
  'l''auteur répond sous son retour'
);

-- ============================================================
-- 2. Son édition le lit, sans nom ni note privée
-- ============================================================

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select results_eq(
  $$ select title, author_label, author_avatar, edition_year,
            review ->> 'resultStatus', (review ->> 'durationSeconds')::int,
            review ->> 'changeText', waypoint_name
     from public.community_threads_list('aaaaaaaa-0000-4000-8000-000000000012')
     where category = 'review' $$,
  $$ values ('Mon 80K 2026'::text, 'Participant · 80K · édition 2026'::text,
             '{"kind": "neutral"}'::jsonb, null::smallint, 'finisher'::text, 37800,
             'Partir moins vite.'::text, 'Col du Test'::text) $$,
  'son édition lit le retour : anonyme, sans photo, avec l''instantané choisi'
);

select is(
  (select public.community_thread_read(t.id) -> 'posts' -> 0 ->> 'authorLabel'
   from public.community_threads_list('aaaaaaaa-0000-4000-8000-000000000012') t
   where t.category = 'review'),
  'Participant · 80K · édition 2026',
  'la réponse de l''auteur sous son retour reste anonyme'
);

select ok(
  (select public.community_thread_read(t.id)::text not like '%Note privée%'
     and public.community_thread_read(t.id)::text not like '%Alice%'
   from public.community_threads_list('aaaaaaaa-0000-4000-8000-000000000012') t
   where t.category = 'review'),
  'ni la note privée ni le prénom n''apparaissent (§57)'
);

select lives_ok(
  $$ select public.reply_community_thread(
       (select t.id from public.community_threads_list('aaaaaaaa-0000-4000-8000-000000000012') t
        where t.category = 'review'),
       'Merci pour le conseil !') $$,
  'un participant de l''édition répond'
);

select is(
  public.my_post_race_publication('aaaaaaaa-0000-4000-8000-000000000031'),
  null,
  'la publication d''un autre ne se relit pas'
);

-- Un sujet ordinaire de 2026 : il ne voyagera pas.
select lives_ok(
  $$ select public.create_community_thread(
       'aaaaaaaa-0000-4000-8000-000000000012', 'logistics', 'Navette du retour', 'Horaires ?') $$,
  'un sujet ordinaire dans l''édition 2026'
);

-- ============================================================
-- 3. L'édition suivante lit le retour seul
-- ============================================================

select pg_temp.act_as('12121212-1212-4121-8121-121212121212');

select results_eq(
  $$ select title, edition_year, reply_count
     from public.community_threads_list('aaaaaaaa-0000-4000-8000-0000000001e7') $$,
  $$ values ('Mon 80K 2026'::text, 2026::smallint, 0) $$,
  'l''édition 2027 voit le retour publié de 2026, et lui seul, sans ses réponses'
);

select is(
  (select jsonb_build_array(r -> 'posts', r -> 'canReply', r -> 'fromEarlierEdition')
   from (select public.community_thread_read(t.id) as r
         from public.community_threads_list('aaaaaaaa-0000-4000-8000-0000000001e7') t) x),
  '[[], false, true]'::jsonb,
  'le retour se lit sans les réponses de son édition, sans pouvoir répondre'
);

select lives_ok(
  $$ select public.set_community_useful(
       (select t.id from public.community_threads_list('aaaaaaaa-0000-4000-8000-0000000001e7') t),
       null, true) $$,
  'l''édition suivante le dit utile'
);

select lives_ok(
  $$ select public.report_community_content(
       (select t.id from public.community_threads_list('aaaaaaaa-0000-4000-8000-0000000001e7') t),
       null, 'misinformation', null) $$,
  'l''édition suivante peut le signaler'
);

select throws_ok(
  $$ select public.reply_community_thread(
       (select t.id from public.community_threads_list('aaaaaaaa-0000-4000-8000-0000000001e7') t),
       'Je réponds de 2027') $$,
  '42501', null,
  'l''édition suivante n''y répond pas'
);

reset role;
select set_config('pluka.test_ordinary_thread',
  (select id::text from public.community_threads where title = 'Navette du retour'), true);
select pg_temp.act_as('12121212-1212-4121-8121-121212121212');

select throws_ok(
  $$ select public.community_thread_read(current_setting('pluka.test_ordinary_thread')::uuid) $$,
  '42501', null,
  'un sujet ordinaire de 2026 reste à son édition'
);

-- ============================================================
-- 4. Une autre organisation ne lit rien
-- ============================================================

select pg_temp.act_as('14141414-1414-4141-8141-141414141414');

select throws_ok(
  $$ select public.community_thread_read(current_setting('pluka.test_review')::uuid) $$,
  '42501', null,
  'un participant d''un autre événement ne lit pas le retour'
);

-- ============================================================
-- 5. L'effacement à 12 mois garde le retour publié
-- ============================================================

reset role;

select is(
  (private.purge_expired_data('2027-07-01T00:00:00Z') ->> 'communityReviewReplies')::int,
  2,
  'les deux réponses du retour sont effacées 12 mois après l''édition'
);

select results_eq(
  $$ select t.title, t.status::text from public.community_threads t
     where t.edition_id = 'aaaaaaaa-0000-4000-8000-000000000012' $$,
  $$ values ('Mon 80K 2026'::text, 'published'::text) $$,
  'le retour publié reste ; le sujet ordinaire est effacé'
);

-- ============================================================
-- 6. Retirer, supprimer le bilan
-- ============================================================

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select public.withdraw_post_race_review('aaaaaaaa-0000-4000-8000-000000000031');

select pg_temp.act_as('12121212-1212-4121-8121-121212121212');

select is_empty(
  $$ select 1 from public.community_threads_list('aaaaaaaa-0000-4000-8000-0000000001e7') $$,
  'retiré, le retour disparaît de l''édition suivante'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select lives_ok(
  $$ select public.publish_post_race_review(
       'aaaaaaaa-0000-4000-8000-000000000031', 'Mon 80K, signé', 'Partez prudemment.',
       true, false, false) $$,
  'retiré, le retour peut être republié'
);

select is(
  (select author_label from public.community_threads_list('aaaaaaaa-0000-4000-8000-000000000012')
   where title = 'Mon 80K, signé'),
  'Alice D.',
  'republié avec son prénom, le retour est signé'
);

delete from public.post_race_reviews where id = 'aaaaaaaa-0000-4000-8000-000000000131';

reset role;

select is_empty(
  $$ select 1 from public.community_threads t
     where t.title = 'Mon 80K, signé' and t.status <> 'deleted' $$,
  'supprimer son bilan retire son retour publié'
);

select * from finish();
rollback;
