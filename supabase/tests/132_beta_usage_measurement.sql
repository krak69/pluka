-- PLUKA — Mesure d'usage de la bêta
-- Référence : migration 0163 · 03_PRIVACY_RLS §66, §96 · AGENTS §63
--
-- 1. Les étapes clés écrivent un événement, côté base, sans contenu.
-- 2. Une ligne importée n'est une course ajoutée qu'à son activation.
-- 3. Les lectures ne portent que sur les testeurs bêta ; la lecture par
--    testeur ne rend que des étapes et des dates, et elle est journalisée.
-- 4. PLUKA admin lit tout ; le support ne lit que le parcours d'un testeur ;
--    un coureur rien ; la table brute reste fermée.
-- 5. La purge efface au-delà d'un an ; la fermeture d'un compte anonymise.

begin;

create extension if not exists pgtap;

select plan(25);

delete from private.analytics_events;

\ir _personas.psql

-- Runner A est testeur ; Runner B ne l'est pas (même parcours, hors bêta).
-- La base locale peut porter de vrais accès : le test part d'une liste vide.
delete from public.beta_access_grants;
update public.users set platform_role = 'pluka_admin', staff_role = 'support'
where id = '99999999-9999-4999-8999-999999999999';
insert into public.beta_access_grants (user_id, scope_type, reason) values
  ('11111111-1111-4111-8111-111111111111', 'global', 'testeur');

-- ============================================================
-- 1. Écriture
-- ============================================================

select is(
  (select array_agg(distinct event_name order by event_name)
   from private.analytics_events where user_id = '11111111-1111-4111-8111-111111111111'),
  array['account_created', 'assistant_added', 'bag_created', 'nutrition_started',
        'outing_created', 'plan_generated', 'post_race_review_written',
        'question_asked', 'race_added'],
  'USAGE-01 — les étapes franchies par les fixtures sont enregistrées'
);

select is(
  (select count(*) from private.analytics_events where metadata <> '{}'::jsonb),
  0::bigint,
  'USAGE-02 — aucun événement ne porte de contenu'
);

select is(
  (select race_id from private.analytics_events
   where event_name = 'plan_generated' and user_id = '11111111-1111-4111-8111-111111111111'),
  'aaaaaaaa-0000-4000-8000-000000000013'::uuid,
  'USAGE-03 — un événement de préparation porte sa course'
);

insert into public.pluka_messages (conversation_id, role, content) values
  ('aaaaaaaa-0000-4000-8000-000000000121', 'assistant', 'Oui, au départ.');

select is(
  (select count(*) from private.analytics_events
   where event_name = 'question_asked' and user_id = '11111111-1111-4111-8111-111111111111'),
  1::bigint,
  'USAGE-04 — une réponse de PLUKA n''est pas une question posée'
);

-- ============================================================
-- 2. Ligne importée
-- ============================================================

insert into public.participant_races (id, race_id, invite_email, bib_number) values
  ('aaaaaaaa-0000-4000-8000-0000000003a1', 'aaaaaaaa-0000-4000-8000-000000000013',
   'importe@test.pluka', '777');

select is(
  (select count(*) from private.analytics_events
   where participant_race_id = 'aaaaaaaa-0000-4000-8000-0000000003a1'),
  0::bigint,
  'USAGE-05 — une ligne importée sans personne n''est pas une course ajoutée'
);

update public.participant_races set user_id = '22222222-2222-4222-8222-222222222222'
where id = 'aaaaaaaa-0000-4000-8000-0000000003a1';

select is(
  (select event_name from private.analytics_events
   where participant_race_id = 'aaaaaaaa-0000-4000-8000-0000000003a1'),
  'race_added',
  'USAGE-06 — l''activation de la ligne ajoute la course'
);

update public.participant_races set bib_number = '778'
where id = 'aaaaaaaa-0000-4000-8000-0000000003a1';

select is(
  (select count(*) from private.analytics_events
   where participant_race_id = 'aaaaaaaa-0000-4000-8000-0000000003a1'),
  1::bigint,
  'USAGE-07 — une mise à jour ultérieure n''ajoute rien'
);

-- ============================================================
-- 3. Lectures : agrégats de testeurs
-- ============================================================

select pg_temp.act_as('88888888-8888-4888-8888-888888888888');

select is(
  (select array_agg(step order by step) from public.admin_beta_usage_steps()),
  array['account_created', 'assistant_added', 'bag_created', 'nutrition_started',
        'outing_created', 'plan_generated', 'post_race_review_written',
        'question_asked', 'race_added'],
  'USAGE-08 — les neuf étapes, toujours, même à zéro'
);

select is(
  (select testers from public.admin_beta_usage_steps() where step = 'race_added'),
  1::bigint,
  'USAGE-09 — seul le testeur compte : Runner B, hors bêta, n''entre pas'
);

select is(
  (select distinct total_testers from public.admin_beta_usage_steps()),
  1::bigint,
  'USAGE-10 — le total est celui des testeurs bêta'
);

select is(
  (select active_testers from public.admin_beta_usage_weeks(2, now()) order by week_start desc limit 1),
  1::bigint,
  'USAGE-11 — la semaine en cours compte le testeur actif'
);

select is(
  (select count(*) from public.admin_beta_usage_weeks(8, now())),
  8::bigint,
  'USAGE-12 — une ligne par semaine demandée'
);

select is(
  (select array_agg(user_id) from public.admin_beta_testers()),
  array['11111111-1111-4111-8111-111111111111'::uuid],
  'USAGE-17 — la liste ne nomme que les testeurs'
);

select is(
  (select steps_reached from public.admin_beta_testers()),
  9,
  'USAGE-18 — la liste compte les étapes franchies sur neuf'
);

select is(
  (select array_agg(step order by step) from public.admin_user_beta_usage('11111111-1111-4111-8111-111111111111')
   where times > 0 and first_at is not null),
  array['account_created', 'assistant_added', 'bag_created', 'nutrition_started',
        'outing_created', 'plan_generated', 'post_race_review_written',
        'question_asked', 'race_added'],
  'USAGE-19 — le parcours d''un testeur donne chaque étape et sa date'
);

select is(
  (select count(*) from public.admin_user_beta_usage('22222222-2222-4222-8222-222222222222')),
  0::bigint,
  'USAGE-20 — rien pour un compte hors bêta'
);

-- ============================================================
-- 4. Gardes
-- ============================================================

select pg_temp.act_as('99999999-9999-4999-8999-999999999999');

select throws_ok(
  $$ select * from public.admin_beta_usage_steps() $$,
  '42501', null,
  'USAGE-13 — le support ne lit pas la mesure d''usage'
);

select throws_ok(
  $$ select * from public.admin_beta_testers() $$,
  '42501', null,
  'USAGE-21 — le support ne lit pas la liste des testeurs'
);

select is(
  (select count(*) from public.admin_user_beta_usage('11111111-1111-4111-8111-111111111111')),
  9::bigint,
  'USAGE-22 — le support lit le parcours d''un testeur, pour l''aider'
);

select pg_temp.act_as('11111111-1111-4111-8111-111111111111');

select throws_ok(
  $$ select * from public.admin_beta_usage_weeks() $$,
  '42501', null,
  'USAGE-14 — un coureur ne lit pas la mesure d''usage'
);

select throws_ok(
  $$ select * from private.analytics_events $$,
  '42501', null,
  'USAGE-15 — la table brute reste fermée'
);

-- ============================================================
-- 5. Conservation
-- ============================================================

reset role;

select is(
  (select array_agg(action || ':' || coalesce(entity_id::text, '-') order by action)
   from private.audit_logs
   where actor_user_id = '88888888-8888-4888-8888-888888888888'
     and action in ('beta_usage.testers_read', 'user.beta_usage_read')),
  array['beta_usage.testers_read:-', 'beta_usage.testers_read:-',
        'user.beta_usage_read:11111111-1111-4111-8111-111111111111'],
  'USAGE-23 — chaque lecture nominative est journalisée, pas celle d''un compte hors bêta'
);

select is(
  (select count(*) from private.audit_logs
   where actor_user_id = '99999999-9999-4999-8999-999999999999'
     and action = 'user.beta_usage_read'),
  1::bigint,
  'USAGE-25 — la lecture du support est journalisée aussi'
);

-- Une fonction `stable` tourne en lecture seule par l'API : son audit échouerait.
select is(
  (select array_agg(distinct provolatile) from pg_proc
   where oid in ('public.admin_beta_testers()'::regprocedure,
                 'public.admin_user_beta_usage(uuid)'::regprocedure)),
  array['v'::"char"],
  'USAGE-24 — les lectures journalisées peuvent écrire le journal'
);

insert into private.analytics_events (event_name, user_id, created_at) values
  ('outing_created', '11111111-1111-4111-8111-111111111111', now() - interval '13 months');

select is(
  private.purge_usage_events(now()),
  1,
  'USAGE-16 — la purge efface les événements de plus d''un an, et eux seuls'
);

select * from finish();
rollback;
