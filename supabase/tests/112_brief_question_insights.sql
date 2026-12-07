-- PLUKA — Brief : les sujets participants
-- Référence : migration 0141 ; 00_PRODUCT_SPEC §27.1, §27.2, §34 ; RACE_INTELLIGENCE §115, §117.
-- Le Brief reprend les agrégats des questions : ≥ 10 participants, aucun texte. Données SIMULÉES.

begin;

create extension if not exists pgtap;

select plan(7);

\ir _personas.psql

insert into auth.users (id, email)
select format('cccccccc-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid, format('brief-%s@test.pluka', g)
from generate_series(1, 12) g;
insert into public.participant_races (id, race_id, user_id)
select format('dddddddd-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       'aaaaaaaa-0000-4000-8000-000000000013',
       format('cccccccc-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid
from generate_series(1, 12) g;
insert into public.pluka_conversations (id, user_id, participant_race_id, title)
select format('eeeeeeee-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       format('cccccccc-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       format('dddddddd-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid, 'Q'
from generate_series(1, 12) g;
-- 12 coureurs sans réponse sur les navettes ; 9 sur les ravitaillements (sous le seuil).
insert into public.pluka_messages (conversation_id, role, content, answer_status, theme, created_at)
select format('eeeeeeee-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid, 'user'::public.message_role,
       'Texte privé ' || g, 'not_found', 'transport', now() - interval '1 day'
from generate_series(1, 12) g
union all
select format('eeeeeeee-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid, 'user'::public.message_role,
       'Texte privé ' || g, 'not_found', 'aid', now() - interval '1 day'
from generate_series(1, 9) g;

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
create temp table b1 on commit drop as
select public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') -> 'content' as c;
reset role;
grant select on b1 to authenticated;

select is(
  (select r -> 'questions' -> 'themes'
   from b1, jsonb_array_elements(c -> 'races') r where r ->> 'name' = (select name from public.races where id = 'aaaaaaaa-0000-4000-8000-000000000013')),
  '[{"theme": "transport", "participantCount": 12}]'::jsonb,
  'BQ-01 — le Brief dit les thèmes les plus demandés (questions agrégées à jour à l''écriture)');
select is(
  (select r -> 'questions' -> 'missing'
   from b1, jsonb_array_elements(c -> 'races') r where r ->> 'name' = (select name from public.races where id = 'aaaaaaaa-0000-4000-8000-000000000013')),
  '[{"theme": "transport", "participantCount": 12}]'::jsonb,
  'BQ-02 — et les thèmes restés sans information publiée');
select ok((select c::text not like '%"aid"%' from b1), 'BQ-03 — rien sous 10 participants');
select ok((select c::text !~ '(cccccccc|dddddddd|eeeeeeee|Texte privé)' from b1),
  'BQ-04 — ni identité, ni conversation, ni texte de question : le Brief se partage');
select ok(
  (select bool_and(r -> 'questions' = 'null'::jsonb or r ? 'questions')
   from b1, jsonb_array_elements(c -> 'races') r),
  'BQ-05 — chaque épreuve porte sa clé, nulle sans agrégat');

-- Une réponse publiée : le Brief se réécrit à l'engagement (0142), le manque en disparaît.
select pg_temp.act_as('55555555-5555-4555-8555-555555555555');
create temp table answered on commit drop as select public.publish_race_answer('aaaaaaaa-0000-4000-8000-000000000013', 'transport', 'Navettes depuis la gare à 5 h.') as id;
reset role;
-- Le déclencheur est différé à l'engagement : le test, qui s'annule, le déclenche ici.
set constraints private.trg_publication_refresh_organizer_brief immediate;
select is(
  (select r -> 'questions' -> 'missing' from public.organizer_briefs b, jsonb_array_elements(b.content -> 'races') r
   where b.edition_id = 'aaaaaaaa-0000-4000-8000-000000000012' and b.race_id is null
     and r ->> 'name' = (select name from public.races where id = 'aaaaaaaa-0000-4000-8000-000000000013')),
  '[]'::jsonb,
  'BQ-06 — une réponse publiée réécrit le Brief et retire le thème des manques (0142)');

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.organizer_brief('aaaaaaaa-0000-4000-8000-000000000012') $$,
  '42501', null, 'BQ-07 — un coureur ne lit pas le Brief');
reset role;

select * from finish();
rollback;
