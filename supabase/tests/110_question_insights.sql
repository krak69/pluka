-- PLUKA — Questions participants agrégées, tranche 1
-- Référence : migration 0139 ; 00_PRODUCT_SPEC §34 ; 03_PRIVACY_RLS §65 ;
-- ACCEPTANCE AC-B2B-Q-01 à 04 ; AGENTS §20.
--
-- L'organisation lit des agrégats de 7 jours, chacun d'au moins 10
-- participants : thèmes, informations publiées beaucoup demandées,
-- informations manquantes. Ni identité, ni message, ni texte de question.

begin;

create extension if not exists pgtap;

select plan(14);

\ir _personas.psql

-- 21 coureurs inscrits au 80K d'Org A. Données SIMULÉES.
insert into auth.users (id, email)
select format('cccccccc-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       format('coureur-%s@test.pluka', g)
from generate_series(1, 21) g;
insert into public.participant_races (id, race_id, user_id)
select format('dddddddd-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       'aaaaaaaa-0000-4000-8000-000000000013',
       format('cccccccc-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid
from generate_series(1, 21) g;
insert into public.pluka_conversations (id, user_id, participant_race_id, title)
select format('eeeeeeee-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       format('cccccccc-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       format('dddddddd-0000-4000-8000-%s', lpad(g::text, 12, '0'))::uuid,
       'Question privée'
from generate_series(1, 21) g;

create function pg_temp.question(p_runner integer, p_theme text, p_status text, p_at timestamptz,
                                 p_fact_version uuid default null)
returns void language plpgsql as $$
declare v_q uuid; v_a uuid;
begin
  insert into public.pluka_messages (conversation_id, role, content, answer_status, theme, created_at)
  values (format('eeeeeeee-0000-4000-8000-%s', lpad(p_runner::text, 12, '0'))::uuid, 'user',
          'Texte privé du coureur ' || p_runner, p_status, p_theme, p_at)
  returning id into v_q;
  if p_status in ('answered', 'not_found', 'unavailable') then
    insert into public.pluka_messages (conversation_id, role, content, reply_to_message_id)
    values (format('eeeeeeee-0000-4000-8000-%s', lpad(p_runner::text, 12, '0'))::uuid,
            'assistant', 'Réponse', v_q)
    returning id into v_a;
    if p_fact_version is not null then
      insert into public.pluka_answer_sources (message_id, fact_version_id) values (v_a, p_fact_version);
    end if;
  end if;
end;
$$;

-- 11 coureurs : la veste, réponse appuyée sur le fait publié.
select pg_temp.question(g, 'equipment', 'answered', now() - interval '1 day',
                        'aaaaaaaa-0000-4000-8000-000000000094') from generate_series(1, 11) g;
-- 10 coureurs : les navettes, rien de publié pour répondre.
select pg_temp.question(g, 'transport', 'not_found', now() - interval '2 days') from generate_series(1, 10) g;
-- 9 coureurs : les ravitos — sous le seuil.
select pg_temp.question(g, 'aid', 'not_found', now() - interval '1 day') from generate_series(12, 20) g;
-- 10 coureurs, il y a 8 jours : hors de la fenêtre.
select pg_temp.question(g, 'bag', 'not_found', now() - interval '8 days') from generate_series(12, 21) g;
-- 10 coureurs sans réponse exploitable : en attente ou indisponible.
select pg_temp.question(g, 'start', case when g % 2 = 0 then 'pending' else 'unavailable' end,
                        now() - interval '1 hour') from generate_series(12, 21) g;

-- ------------------------------------------------------------
-- Ce que l'organisation lit
-- ------------------------------------------------------------

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
create temp table qi on commit drop as
select public.organizer_question_insights('aaaaaaaa-0000-4000-8000-000000000013') as r;
reset role;
grant select on qi to authenticated;

select is(
  (select r -> 'themes' from qi),
  '[{"theme": "equipment", "participantCount": 11}, {"theme": "transport", "participantCount": 10}]'::jsonb,
  'QI-01 — les thèmes d''au moins 10 participants, du plus demandé au moins demandé');
select is(
  (select (d ->> 'factId') || '|' || (d ->> 'participantCount') || '|' || (d ->> 'value')
   from qi, jsonb_array_elements(r -> 'documented') d),
  'aaaaaaaa-0000-4000-8000-000000000093|11|Veste imperméable à coutures étanchées',
  'QI-02 — un fait publié beaucoup demandé : information beaucoup demandée (AC-B2B-Q-04)');
select is(
  (select r -> 'missing' from qi),
  '[{"theme": "transport", "participantCount": 10, "answerPublishedAt": null}]'::jsonb,
  'QI-03 — sans fait publié pour répondre : information manquante potentielle (AC-B2B-Q-03)');
select ok(
  (select r::text not like '%"aid"%' from qi),
  'QI-04 — un thème de 9 participants n''apparaît nulle part (seuil 10)');
select ok(
  (select r::text not like '%"bag"%' and r::text not like '%"start"%' from qi),
  'QI-05 — ni les questions de plus de 7 jours, ni celles restées sans réponse');
select ok(
  (select r::text !~ '(cccccccc|dddddddd|eeeeeeee|Texte privé)' from qi),
  'QI-06 — ni identité, ni participation, ni conversation, ni texte de question (AC-B2B-Q-01)');
select ok(
  (select bool_and(participant_count >= 10 and normalized_question is null)
   from public.question_insight_snapshots where race_id = 'aaaaaaaa-0000-4000-8000-000000000013'),
  'QI-07 — chaque snapshot a au moins 10 participants et aucun texte normalisé');

-- ------------------------------------------------------------
-- Qui lit
-- ------------------------------------------------------------

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select is(
  (select count(*) from public.question_insight_snapshots),
  4::bigint,
  'QI-08 — un membre de l''organisation lit les snapshots de sa course');
reset role;

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.organizer_question_insights('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'QI-09 — un coureur ne lit pas les questions agrégées');
select is_empty(
  $$ select id from public.question_insight_snapshots $$,
  'QI-10 — ni les snapshots');
reset role;

select pg_temp.act_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.organizer_question_insights('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'QI-11 — une autre organisation non plus');
select is_empty(
  $$ select id from public.question_insight_snapshots $$,
  'QI-12 — ni ses snapshots');
reset role;

select pg_temp.act_as('99999999-9999-4999-8999-999999999999');
select throws_ok(
  $$ select public.organizer_question_insights('aaaaaaaa-0000-4000-8000-000000000013') $$,
  '42501', null,
  'QI-13 — un ancien membre non plus');
reset role;

select pg_temp.act_as('66666666-6666-4666-8666-666666666666');
select is_empty(
  $$ select id from public.pluka_messages $$,
  'QI-14 — et l''organisation ne lit toujours aucun message');
reset role;

select * from finish();
rollback;
