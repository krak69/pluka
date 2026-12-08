-- PLUKA — Demander à PLUKA, tranche 1 : informations de la course
-- Référence : migration 0138 ; 00_PRODUCT_SPEC §22 ; 03_PRIVACY_RLS §63, §64 ;
-- SOURCES_EXTRACTION §47 à §49 ; ACCEPTANCE AC-ASK-01 à 03, P36 ; thème 0139.
--
-- Le propriétaire d'une participation pose une question, une à la fois ; le
-- worker lit les faits publiés et les passages des sources de la course,
-- jamais ceux d'une autre ; les citations sont revérifiées contre la course ;
-- personne d'autre — pas même l'organisation — ne lit la conversation.

begin;

create extension if not exists pgtap;

select plan(23);

\ir _personas.psql

-- La source de la course, prête, et un passage qui parle de bâtons.
update public.sources set status = 'ready', current_snapshot_id = 'aaaaaaaa-0000-4000-8000-000000000092'
where id = 'aaaaaaaa-0000-4000-8000-000000000091';
insert into private.source_chunks
  (id, source_snapshot_id, chunk_index, page_start, page_end, section_label, content, content_hash)
values
  ('aaaaaaaa-0000-4000-8000-0000000001c1', 'aaaaaaaa-0000-4000-8000-000000000092', 0, 4, 4,
   'Article 9', 'Les bâtons sont autorisés sur tout le parcours.', repeat('c', 64));

-- Une autre course, d'une autre organisation, avec le même mot.
insert into public.sources (id, edition_id, organization_id, source_type, title, url, status) values
  ('bbbbbbbb-0000-4000-8000-000000000091', 'bbbbbbbb-0000-4000-8000-000000000012',
   'aaaaaaaa-0000-4000-8000-000000000002', 'url', 'Règlement Org B', 'https://exemple.test/b', 'ready');
insert into public.source_snapshots (id, source_id, version_number, content_hash) values
  ('bbbbbbbb-0000-4000-8000-000000000092', 'bbbbbbbb-0000-4000-8000-000000000091', 1, repeat('b', 64));
update public.sources set current_snapshot_id = 'bbbbbbbb-0000-4000-8000-000000000092'
where id = 'bbbbbbbb-0000-4000-8000-000000000091';
insert into private.source_chunks
  (id, source_snapshot_id, chunk_index, content, content_hash)
values
  ('bbbbbbbb-0000-4000-8000-0000000001c1', 'bbbbbbbb-0000-4000-8000-000000000092', 0,
   'Les bâtons sont interdits.', repeat('d', 64));

-- ------------------------------------------------------------
-- Poser une question
-- ------------------------------------------------------------

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
create temp table asked on commit drop as
select public.ask_pluka('aaaaaaaa-0000-4000-8000-000000000031', null,
  '  Les bâtons sont-ils autorisés ?  ') as r;
reset role;
grant select on asked to authenticated, service_role;

select is(
  (select m.answer_status || '|' || m.content from public.pluka_messages m
   where m.id = (select (r ->> 'messageId')::uuid from asked)),
  'pending|Les bâtons sont-ils autorisés ?',
  'ASK-01 — la question est enregistrée, nettoyée, en attente');
select is(
  (select count(*) from private.outbox_events
   where event_type = 'ask.answer' and aggregate_id = (select (r ->> 'messageId')::uuid from asked)),
  1::bigint,
  'ASK-02 — un événement ask.answer part avec elle');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  format($$ select public.ask_pluka('aaaaaaaa-0000-4000-8000-000000000031', %L, 'Et la veste ?') $$,
    (select r ->> 'conversationId' from asked)),
  '55000', null,
  'ASK-03 — une question à la fois : la suivante attend la réponse');
select throws_ok(
  $$ select public.ask_pluka('aaaaaaaa-0000-4000-8000-000000000031', null, '?') $$,
  '22023', null,
  'ASK-04 — une question vide est refusée');
select throws_ok(
  $$ insert into public.pluka_messages (conversation_id, role, content)
     values ('aaaaaaaa-0000-4000-8000-000000000121', 'assistant', 'réponse inventée') $$,
  '42501', null,
  'ASK-05 — le client n''écrit pas de message lui-même (§63)');
select throws_ok(
  $$ insert into public.pluka_conversations (user_id, participant_race_id)
     values ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000031') $$,
  '42501', null,
  'ASK-06 — ni une conversation');
reset role;

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');
select throws_ok(
  $$ select public.ask_pluka('aaaaaaaa-0000-4000-8000-000000000031', null, 'Les bâtons ?') $$,
  '42501', null,
  'ASK-07 — un autre coureur ne pose pas de question sur cette participation');
reset role;

-- ------------------------------------------------------------
-- Les preuves du worker
-- ------------------------------------------------------------

set local role service_role;
create temp table ctx on commit drop as
select public.worker_ask_context((select (r ->> 'messageId')::uuid from asked)) as c;
reset role;
grant select on ctx to authenticated, service_role;

select is(
  (select jsonb_agg(f ->> 'factVersionId') from ctx, jsonb_array_elements(c -> 'facts') f),
  '["aaaaaaaa-0000-4000-8000-000000000094"]'::jsonb,
  'ASK-08 — les faits publiés de la course, pas le brouillon (§48)');
select is(
  (select jsonb_agg(x ->> 'chunkId') from ctx, jsonb_array_elements(c -> 'chunks') x),
  '["aaaaaaaa-0000-4000-8000-0000000001c1"]'::jsonb,
  'ASK-09 — les passages des sources de la course, jamais d''une autre');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  format($$ select public.worker_ask_context(%L) $$, (select r ->> 'messageId' from asked)),
  '42501', null,
  'ASK-10 — un coureur n''appelle pas les fonctions du worker');
reset role;

-- ------------------------------------------------------------
-- La réponse
-- ------------------------------------------------------------

set local role service_role;
select public.worker_record_ask_answer(
  (select (r ->> 'messageId')::uuid from asked), 'answered',
  'Oui, les bâtons sont autorisés.',
  '[{"factVersionId": "aaaaaaaa-0000-4000-8000-000000000094"},
    {"chunkId": "aaaaaaaa-0000-4000-8000-0000000001c1"},
    {"chunkId": "bbbbbbbb-0000-4000-8000-0000000001c1"}]'::jsonb,
  'modele-test', 'ask-course-1.0.0', 300, 20, 'transport');
select is(
  public.worker_record_ask_answer((select (r ->> 'messageId')::uuid from asked), 'answered',
    'doublon', '[]'::jsonb, 'modele-test', 'ask-course-1.0.0', 1, 1, null) ->> 'created',
  'false',
  'ASK-11 — une réponse rejouée n''est pas doublée');
reset role;

select is(
  (select count(*) from public.pluka_answer_sources a
   join public.pluka_messages m on m.id = a.message_id
   where m.reply_to_message_id = (select (r ->> 'messageId')::uuid from asked)),
  2::bigint,
  'ASK-12 — seules les preuves de cette course sont citées');
select is(
  (select answer_status from public.pluka_messages where id = (select (r ->> 'messageId')::uuid from asked)),
  'answered',
  'ASK-13 — la question est close');
select is(
  (select theme from public.pluka_messages where id = (select (r ->> 'messageId')::uuid from asked)),
  'equipment',
  'ASK-23 — le fait cité donne le thème, pas le modèle (0139)');

-- ------------------------------------------------------------
-- Relire
-- ------------------------------------------------------------

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
create temp table conv on commit drop as
select public.ask_pluka_conversation('aaaaaaaa-0000-4000-8000-000000000031',
  (select (r ->> 'conversationId')::uuid from asked)) as c;
reset role;
grant select on conv to authenticated;

select is(
  (select jsonb_array_length(c -> 'conversations') from conv),
  2,
  'ASK-21 — et la liste de ses conversations sur cette course');
select is(
  (select jsonb_array_length(c -> 'messages') from conv),
  2,
  'ASK-14 — la conversation : la question et sa réponse');
select is(
  (select m -> 'citations' -> 0 ->> 'title' || '|' || (m -> 'citations' -> 0 ->> 'excerpt')
     || '|' || (m -> 'citations' -> 0 ->> 'trustLevel')
   from conv, jsonb_array_elements(c -> 'messages') m where m ->> 'role' = 'assistant'),
  'Règlement officiel|Article 7 — matériel obligatoire|community',
  'ASK-15 — un fait cité donne sa source, son extrait et son niveau de confiance');
select is(
  (select (m -> 'citations' -> 1 ->> 'pageStart') || '|' || (m -> 'citations' -> 1 ->> 'sectionLabel')
   from conv, jsonb_array_elements(c -> 'messages') m where m ->> 'role' = 'assistant'),
  '4|Article 9',
  'ASK-16 — un passage cité donne sa page et sa section');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select lives_ok(
  format($$ select public.ask_pluka('aaaaaaaa-0000-4000-8000-000000000031', %L, 'Et la veste ?') $$,
    (select c ->> 'id' from conv)),
  'ASK-17 — la réponse reçue, la question suivante passe');
reset role;

-- Garde-fou : 5 questions par 24 h, et l'heure où reposer (0146). Toutes les
-- questions de ce test datent de now() : une place se libère 24 h plus tard.
insert into public.pluka_messages (conversation_id, role, content, answer_status)
select 'aaaaaaaa-0000-4000-8000-000000000121', 'user', 'question ' || g, 'answered'
from generate_series(1, 3) g;
select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.ask_pluka('aaaaaaaa-0000-4000-8000-000000000031', null, 'Une de plus ?') $$,
  '55000',
  'ASK_DAILY_LIMIT retry_at='
    || to_char((now() + interval '24 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'ASK-22 — au-delà de 5 questions en 24 h, la suivante attend, et l''erreur dit jusqu''à quand');
reset role;

-- ------------------------------------------------------------
-- Personne d'autre (P36)
-- ------------------------------------------------------------

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');
select throws_ok(
  $$ select public.ask_pluka_conversation('aaaaaaaa-0000-4000-8000-000000000031', null) $$,
  '42501', null,
  'ASK-18 — un autre coureur ne lit pas la conversation');
reset role;

select pg_temp.act_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.ask_pluka_conversation('aaaaaaaa-0000-4000-8000-000000000031', null) $$,
  '42501', null,
  'ASK-19 — le propriétaire de l''organisation non plus');
select is_empty(
  $$ select id from public.pluka_answer_sources $$,
  'ASK-20 — ni les sources de ses réponses');
reset role;

select * from finish();
rollback;
