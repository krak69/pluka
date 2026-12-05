-- PLUKA — « Qu'est-ce qui t'a le plus aidé ? » et « Et PLUKA ? »
-- Référence : migration 0130 · 00_PRODUCT_SPEC §23 · 03_PRIVACY_RLS §56
-- · décisions du 2026-12-05
--
-- 1. « Le plus aidé » s'écrit pour tout coureur, avec ou sans bilan complet.
-- 2. « Et PLUKA ? » après le bilan, renvoyable ; jamais sans bilan, jamais
--    sur la course d'un autre, jamais vide.
-- 3. L'organisation ne lit rien ; l'équipe PLUKA lit sans identité.

begin;

create extension if not exists pgtap;

select plan(16);

\ir _personas.psql

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

-- ============================================================
-- 1. Le plus aidé
-- ============================================================

select lives_ok(
  $$select public.save_post_race_review(
      'aaaaaaaa-0000-4000-8000-000000000031', 'finisher', false, 36000,
      p_helped_most => array['plan', 'nutrition', 'plan'])$$,
  'PLUKA-FB — « le plus aidé » sans bilan complet'
);

select is(
  (select helped_most from public.post_race_reviews
    where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'),
  array['nutrition', 'plan'],
  'PLUKA-FB — sans doublon'
);

select lives_ok(
  $$select public.save_post_race_review(
      'aaaaaaaa-0000-4000-8000-000000000031', 'finisher', true, 36000,
      p_private_note => 'Genou')$$,
  'PLUKA-FB — un envoi sans la question'
);

select is(
  (select helped_most from public.post_race_reviews
    where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'),
  array['nutrition', 'plan'],
  'PLUKA-FB — laisse la réponse telle quelle'
);

select throws_ok(
  $$select public.save_post_race_review(
      'aaaaaaaa-0000-4000-8000-000000000031', 'finisher', false, 36000,
      p_helped_most => array['meteo'])$$,
  '23514', null,
  'PLUKA-FB — une valeur hors de la liste est refusée'
);

-- ============================================================
-- 2. Et PLUKA ?
-- ============================================================

select lives_ok(
  $$select public.send_pluka_feedback(
      'aaaaaaaa-0000-4000-8000-000000000031', 'a_little', array['mobile'], '  Plus lisible  ')$$,
  'PLUKA-FB — le coureur envoie son retour'
);

select results_eq(
  $$select pluka_help::text, pluka_improve_areas, pluka_feedback, pluka_feedback_at is not null
      from public.post_race_reviews
     where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'$$,
  $$values ('a_little', array['mobile'], 'Plus lisible', true)$$,
  'PLUKA-FB — enregistré, texte nettoyé'
);

select lives_ok(
  $$select public.send_pluka_feedback(
      'aaaaaaaa-0000-4000-8000-000000000031', 'a_lot', null, null)$$,
  'PLUKA-FB — renvoyer pour corriger'
);

select results_eq(
  $$select pluka_help::text, pluka_improve_areas, pluka_feedback
      from public.post_race_reviews
     where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'$$,
  $$values ('a_lot', '{}'::text[], null::text)$$,
  'PLUKA-FB — le nouvel envoi remplace le précédent'
);

select throws_ok(
  $$select public.send_pluka_feedback(
      'aaaaaaaa-0000-4000-8000-000000000031', null, array[]::text[], '   ')$$,
  '22023', 'EMPTY_FEEDBACK',
  'PLUKA-FB — un envoi vide est refusé'
);

select is_empty(
  $$with changed as (
      update public.post_race_reviews set pluka_help = 'not_really'
       where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'
      returning 1)
    select * from changed$$,
  'PLUKA-FB — pas d’écriture directe (aucune ligne touchée)'
);

select throws_ok(
  $$select public.admin_runner_feedback()$$,
  '42501', null,
  'PLUKA-FB — un coureur ne lit pas les retours'
);

select pg_temp.act_as('22222222-2222-4222-8222-222222222222');

select throws_ok(
  $$select public.send_pluka_feedback(
      'aaaaaaaa-0000-4000-8000-000000000031', 'not_really', null, 'pas le mien')$$,
  'P0002', 'NOT_FOUND',
  'PLUKA-FB — pas sur la course d’un autre'
);

-- ============================================================
-- 3. Qui lit
-- ============================================================

select pg_temp.act_as('44444444-4444-4444-8444-444444444444');

select is_empty(
  $$select 1 from public.post_race_reviews
     where participant_race_id = 'aaaaaaaa-0000-4000-8000-000000000031'$$,
  'PLUKA-FB — l’organisation ne lit pas le retour'
);

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select results_eq(
  $$select helped_most, pluka_help::text, sent_on is not null
      from public.admin_runner_feedback()$$,
  $$values (array['nutrition', 'plan'], 'a_lot', true)$$,
  'PLUKA-FB — l’équipe PLUKA lit les réponses'
);

select is_empty(
  $$select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'admin_runner_feedback'
     union all
    select 1 from pg_proc p
     cross join lateral unnest(p.proargnames) as a(name)
     where p.proname = 'admin_runner_feedback'
       and a.name in ('user_id', 'email', 'first_name', 'last_name', 'participant_race_id')$$,
  'PLUKA-FB — sans compte, nom ni participation'
);

select * from finish();
rollback;
