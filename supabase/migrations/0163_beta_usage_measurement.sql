-- PLUKA V1 — Mesure d'usage de la bêta
-- File target: supabase/migrations/0163_beta_usage_measurement.sql
-- Référence : docs/01_ARCHITECTURE.md §24 · docs/03_PRIVACY_RLS.md §66, §96 ·
--             AGENTS.md §62-63 · pluka.run/confidentialite
--
-- POURQUOI
--
-- Pendant la bêta, l'équipe doit savoir où les testeurs décrochent :
-- inscrits sans course, course sans Plan, Plan sans Nutrition… sans le leur
-- demander, et sans lire leur préparation.
--
-- CE QUI EST ENREGISTRÉ
--
-- `private.analytics_events` existe depuis 0001 et restait vide. Un
-- déclencheur y écrit une ligne quand une étape clé est franchie : compte
-- créé, course ajoutée, Plan calculé, Nutrition commencée, sac créé,
-- assistant ajouté, sortie créée, question posée à PLUKA, bilan d'après-course
-- écrit. Une ligne porte le nom de l'étape, la personne, la participation et
-- la course, et l'heure. `metadata` reste vide : ni allure, ni produit, ni
-- quantité, ni texte de question (AGENTS §63, NUTRITION_ENGINE §85).
--
-- Le déclencheur est côté base : l'étape est franchie quand la ligne existe,
-- quel que soit le chemin (app, worker, console). Le client ne déclare rien.
-- Un échec d'écriture de l'événement ne fait jamais échouer le geste du
-- coureur : il devient un avertissement (AGENTS §37).
--
-- Les lignes déjà en base sont reprises une fois, à leur date, pour que la
-- mesure commence avec l'existant.
--
-- CE QUI EST LU
--
-- PLUKA admin, et le support pour le seul parcours d'un testeur (décision de
-- Clément, 2026-12-16 : le support aide les testeurs). Un testeur est un
-- compte qui a eu un accès bêta ouvert (actif ou terminé).
--
-- - Agrégats : par étape, combien de testeurs l'ont franchie ; par semaine,
--   combien sont actifs.
-- - Par testeur (décision de Clément, 2026-12-16 : suivre et aider un testeur
--   qui écrit) : la liste des testeurs avec le nombre d'étapes franchies et
--   leur dernière activité, et le parcours d'un testeur sur sa fiche. Chaque
--   lecture nominative est inscrite au journal (03 §104). Elle ne rend que
--   des étapes et des dates : rien de la préparation elle-même.
--
-- CONSERVATION
--
-- Un an, comme le journal de sécurité ; purge chaque nuit. À la fermeture du
-- compte, `user_id` passe à nul (0001, `on delete set null`) : la ligne ne
-- désigne plus personne (03 §96).

begin;

-- ============================================================
-- 01. Écriture
-- ============================================================

create function private.record_usage_event(
  p_event text,
  p_user_id uuid,
  p_participant_race_id uuid default null,
  p_race_id uuid default null
)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then
    return;
  end if;

  insert into private.analytics_events (event_name, user_id, participant_race_id, race_id)
  values (p_event, p_user_id, p_participant_race_id, p_race_id);
exception when others then
  -- La mesure ne bloque jamais le geste mesuré.
  raise warning 'usage event % not recorded: %', p_event, sqlstate;
end;
$$;

revoke all on function private.record_usage_event(text, uuid, uuid, uuid)
  from public, anon, authenticated;

comment on function private.record_usage_event(text, uuid, uuid, uuid) is
  'Mesure d''usage (0163) : une étape franchie, sans contenu. N''échoue jamais.';

-- La participation d'une ligne : sa personne et sa course.
create function private.usage_participation(p_participant_race_id uuid)
returns table (user_id uuid, race_id uuid)
language sql stable security definer set search_path = '' as $$
  select pr.user_id, pr.race_id
  from public.participant_races pr
  where pr.id = p_participant_race_id;
$$;

revoke all on function private.usage_participation(uuid) from public, anon, authenticated;

create function private.track_usage_event()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_race uuid;
  v_participation uuid;
begin
  case tg_table_name
    when 'users' then
      perform private.record_usage_event('account_created', new.id);

    when 'participant_races' then
      -- Une ligne importée n'a pas encore de personne : la course est
      -- « ajoutée » quand le coureur l'active.
      if new.user_id is not null
         and (tg_op = 'INSERT' or old.user_id is null) then
        perform private.record_usage_event('race_added', new.user_id, new.id, new.race_id);
      end if;

    when 'race_plans' then
      select p.user_id, p.race_id into v_user, v_race
      from private.usage_participation(new.participant_race_id) p;
      perform private.record_usage_event('plan_generated', v_user, new.participant_race_id, v_race);

    when 'nutrition_plans' then
      if new.race_plan_id is not null then
        select rp.participant_race_id into v_participation
        from public.race_plans rp where rp.id = new.race_plan_id;
        select p.user_id, p.race_id into v_user, v_race
        from private.usage_participation(v_participation) p;
      else
        select o.user_id into v_user from public.outings o where o.id = new.outing_id;
      end if;
      perform private.record_usage_event('nutrition_started', v_user, v_participation, v_race);

    when 'bags' then
      select p.user_id, p.race_id into v_user, v_race
      from private.usage_participation(new.participant_race_id) p;
      perform private.record_usage_event('bag_created', v_user, new.participant_race_id, v_race);

    when 'race_assistants' then
      select p.user_id, p.race_id into v_user, v_race
      from private.usage_participation(new.participant_race_id) p;
      perform private.record_usage_event('assistant_added', v_user, new.participant_race_id, v_race);

    when 'outings' then
      perform private.record_usage_event('outing_created', new.user_id);

    when 'pluka_messages' then
      if new.role = 'user' then
        select c.user_id, c.participant_race_id into v_user, v_participation
        from public.pluka_conversations c where c.id = new.conversation_id;
        select p.race_id into v_race from private.usage_participation(v_participation) p;
        perform private.record_usage_event('question_asked', v_user, v_participation, v_race);
      end if;

    when 'post_race_reviews' then
      select p.user_id, p.race_id into v_user, v_race
      from private.usage_participation(new.participant_race_id) p;
      perform private.record_usage_event(
        'post_race_review_written', v_user, new.participant_race_id, v_race
      );
  end case;

  return null;
exception when others then
  raise warning 'usage trigger on % failed: %', tg_table_name, sqlstate;
  return null;
end;
$$;

revoke all on function private.track_usage_event() from public, anon, authenticated;

comment on function private.track_usage_event() is
  'Mesure d''usage (0163) : déclencheur AFTER INSERT des étapes clés. Ne lit aucun contenu.';

create trigger trg_users_usage after insert on public.users
  for each row execute function private.track_usage_event();
create trigger trg_participant_races_usage after insert or update of user_id on public.participant_races
  for each row execute function private.track_usage_event();
create trigger trg_race_plans_usage after insert on public.race_plans
  for each row execute function private.track_usage_event();
create trigger trg_nutrition_plans_usage after insert on public.nutrition_plans
  for each row execute function private.track_usage_event();
create trigger trg_bags_usage after insert on public.bags
  for each row execute function private.track_usage_event();
create trigger trg_race_assistants_usage after insert on public.race_assistants
  for each row execute function private.track_usage_event();
create trigger trg_outings_usage after insert on public.outings
  for each row execute function private.track_usage_event();
create trigger trg_pluka_messages_usage after insert on public.pluka_messages
  for each row execute function private.track_usage_event();
create trigger trg_post_race_reviews_usage after insert on public.post_race_reviews
  for each row execute function private.track_usage_event();

-- ============================================================
-- 02. Reprise de l'existant, à sa date
-- ============================================================

insert into private.analytics_events (event_name, user_id, created_at)
select 'account_created', u.id, u.created_at from public.users u;

insert into private.analytics_events (event_name, user_id, participant_race_id, race_id, created_at)
select 'race_added', pr.user_id, pr.id, pr.race_id, coalesce(pr.joined_at, pr.created_at)
from public.participant_races pr where pr.user_id is not null;

insert into private.analytics_events (event_name, user_id, participant_race_id, race_id, created_at)
select 'plan_generated', pr.user_id, pr.id, pr.race_id, coalesce(rp.generated_at, rp.updated_at)
from public.race_plans rp join public.participant_races pr on pr.id = rp.participant_race_id
where pr.user_id is not null;

insert into private.analytics_events (event_name, user_id, participant_race_id, race_id, created_at)
select 'nutrition_started', coalesce(pr.user_id, o.user_id), pr.id, pr.race_id, np.created_at
from public.nutrition_plans np
left join public.race_plans rp on rp.id = np.race_plan_id
left join public.participant_races pr on pr.id = rp.participant_race_id
left join public.outings o on o.id = np.outing_id
where coalesce(pr.user_id, o.user_id) is not null;

insert into private.analytics_events (event_name, user_id, participant_race_id, race_id, created_at)
select 'bag_created', pr.user_id, pr.id, pr.race_id, b.created_at
from public.bags b join public.participant_races pr on pr.id = b.participant_race_id
where pr.user_id is not null;

insert into private.analytics_events (event_name, user_id, participant_race_id, race_id, created_at)
select 'assistant_added', pr.user_id, pr.id, pr.race_id, ra.created_at
from public.race_assistants ra join public.participant_races pr on pr.id = ra.participant_race_id
where pr.user_id is not null;

insert into private.analytics_events (event_name, user_id, created_at)
select 'outing_created', o.user_id, o.created_at from public.outings o where o.user_id is not null;

insert into private.analytics_events (event_name, user_id, participant_race_id, race_id, created_at)
select 'question_asked', c.user_id, c.participant_race_id, pr.race_id, m.created_at
from public.pluka_messages m
join public.pluka_conversations c on c.id = m.conversation_id
left join public.participant_races pr on pr.id = c.participant_race_id
where m.role = 'user' and c.user_id is not null;

insert into private.analytics_events (event_name, user_id, participant_race_id, race_id, created_at)
select 'post_race_review_written', pr.user_id, pr.id, pr.race_id, r.created_at
from public.post_race_reviews r join public.participant_races pr on pr.id = r.participant_race_id
where pr.user_id is not null;

create index if not exists ix_private_analytics_user_event
  on private.analytics_events (user_id, event_name)
  where user_id is not null;

-- ============================================================
-- 03. Lecture : agrégats, PLUKA admin seulement
-- ============================================================

-- Les testeurs : un accès bêta ouvert, en cours ou terminé. Une réservation
-- sans compte n'est pas encore un testeur ; un accès retiré non plus.
create function private.beta_testers()
returns table (user_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct g.user_id
  from public.beta_access_grants g
  where g.user_id is not null
    and g.status in ('active', 'expired');
$$;

revoke all on function private.beta_testers() from public, anon, authenticated;

create function public.admin_beta_usage_steps()
returns table (step text, testers bigint, total_testers bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_total bigint;
begin
  perform private.assert_pluka_admin('admin_beta_usage_steps');

  select count(*) into v_total from private.beta_testers();

  return query
  with steps(step, position) as (
    values
      ('account_created', 1), ('race_added', 2), ('plan_generated', 3),
      ('nutrition_started', 4), ('bag_created', 5), ('assistant_added', 6),
      ('outing_created', 7), ('question_asked', 8), ('post_race_review_written', 9)
  )
  select s.step,
    (select count(distinct e.user_id)
     from private.analytics_events e
     join private.beta_testers() t on t.user_id = e.user_id
     where e.event_name = s.step),
    v_total
  from steps s
  order by s.position;
end;
$$;

comment on function public.admin_beta_usage_steps() is
  'Mesure d''usage (0163) : par étape, combien de testeurs bêta l''ont franchie. Agrégats, PLUKA admin.';

revoke all on function public.admin_beta_usage_steps() from public, anon;
grant execute on function public.admin_beta_usage_steps() to authenticated;

-- Semaines du lundi, heure de Paris. `p_now` est passé : pas d'horloge cachée
-- dans les tests (AGENTS §35).
create function public.admin_beta_usage_weeks(
  p_weeks integer default 8,
  p_now timestamptz default now()
)
returns table (week_start date, active_testers bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_weeks integer := greatest(1, least(coalesce(p_weeks, 8), 26));
  v_current date := date_trunc('week', p_now at time zone 'Europe/Paris')::date;
begin
  perform private.assert_pluka_admin('admin_beta_usage_weeks');

  return query
  select w.week_start::date,
    (select count(distinct e.user_id)
     from private.analytics_events e
     join private.beta_testers() t on t.user_id = e.user_id
     where (e.created_at at time zone 'Europe/Paris') >= w.week_start
       and (e.created_at at time zone 'Europe/Paris') < w.week_start + interval '7 days')
  from generate_series(
    v_current - (v_weeks - 1) * 7, v_current, interval '7 days'
  ) as w(week_start)
  order by w.week_start;
end;
$$;

comment on function public.admin_beta_usage_weeks(integer, timestamptz) is
  'Mesure d''usage (0163) : testeurs bêta actifs par semaine (au moins une étape franchie). Agrégats, PLUKA admin.';

revoke all on function public.admin_beta_usage_weeks(integer, timestamptz) from public, anon;
grant execute on function public.admin_beta_usage_weeks(integer, timestamptz) to authenticated;

-- ============================================================
-- 04. Conservation : un an
-- ============================================================

create function private.purge_usage_events(p_now timestamptz default now())
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  delete from private.analytics_events where created_at < p_now - interval '1 year';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function private.purge_usage_events(timestamptz) from public, anon, authenticated;

comment on function private.purge_usage_events(timestamptz) is
  'Mesure d''usage (0163) : efface les événements de plus d''un an. Lancée chaque nuit par pg_cron.';

select cron.schedule(
  'pluka-usage-events-purge',
  '27 3 * * *',
  $$ select private.purge_usage_events() $$
);

-- ============================================================
-- 05. Lecture par testeur : nominative, auditée
-- ============================================================

-- Les étapes dans l'ordre du parcours, partagées par les lectures.
create function private.usage_steps()
returns table (step text, step_order integer)
language sql immutable set search_path = '' as $$
  values
    ('account_created', 1), ('race_added', 2), ('plan_generated', 3),
    ('nutrition_started', 4), ('bag_created', 5), ('assistant_added', 6),
    ('outing_created', 7), ('question_asked', 8), ('post_race_review_written', 9);
$$;

revoke all on function private.usage_steps() from public, anon, authenticated;

-- Les lectures nominatives écrivent le journal : `volatile`, pas `stable`.

-- Les testeurs, le plus récemment actif d'abord. Une ligne par testeur : qui,
-- combien d'étapes sur neuf, dernière étape franchie et quand.
create function public.admin_beta_testers()
returns table (
  user_id uuid,
  email text,
  first_name text,
  last_name text,
  steps_reached integer,
  last_step text,
  last_activity_at timestamptz
)
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.assert_pluka_admin('admin_beta_testers');
  perform private.record_audit('beta_usage.testers_read', 'users');

  return query
  select u.id, u.email::text, u.first_name, u.last_name,
    (select count(distinct e.event_name)::integer
     from private.analytics_events e
     where e.user_id = u.id and e.event_name in (select s.step from private.usage_steps() s)),
    last_event.event_name,
    last_event.created_at
  from private.beta_testers() t
  join public.users u on u.id = t.user_id
  left join lateral (
    select e.event_name, e.created_at
    from private.analytics_events e
    where e.user_id = u.id
    order by e.created_at desc, e.id desc
    limit 1
  ) last_event on true
  order by last_event.created_at desc nulls last, u.email;
end;
$$;

comment on function public.admin_beta_testers() is
  'Mesure d''usage (0163) : les testeurs bêta, étapes franchies et dernière activité. Nominative, auditée, PLUKA admin.';

revoke all on function public.admin_beta_testers() from public, anon;
grant execute on function public.admin_beta_testers() to authenticated;

-- Le parcours d'un testeur : les neuf étapes, avec la première et la dernière
-- fois, et combien de fois. Vide pour un compte qui n'est pas testeur : la
-- mesure ne sert qu'à la bêta.
create function public.admin_user_beta_usage(p_user_id uuid)
returns table (step text, times bigint, first_at timestamptz, last_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.assert_pluka_admin('admin_user_beta_usage');

  if not exists (select 1 from private.beta_testers() t where t.user_id = p_user_id) then
    return;
  end if;

  perform private.record_audit('user.beta_usage_read', 'users', p_user_id);

  return query
  select s.step, count(e.id), min(e.created_at), max(e.created_at)
  from private.usage_steps() s
  left join private.analytics_events e
    on e.event_name = s.step and e.user_id = p_user_id
  group by s.step, s.step_order
  order by s.step_order;
end;
$$;

comment on function public.admin_user_beta_usage(uuid) is
  'Mesure d''usage (0163) : le parcours d''un testeur bêta, étape par étape. Nominative, auditée, PLUKA admin et support.';

revoke all on function public.admin_user_beta_usage(uuid) from public, anon;
grant execute on function public.admin_user_beta_usage(uuid) to authenticated;

-- Le support lit le parcours d'un testeur sur sa fiche, pour l'aider ; ni la
-- liste des testeurs ni les totaux. Reprend la liste de 0161, plus une entrée.
create or replace function private.staff_read_actions()
returns text[] language sql immutable set search_path = '' as $$
  select array[
    'admin_platform_counters',
    'admin_list_organizations',
    'admin_get_organization',
    'admin_search_users',
    'admin_get_user',
    'admin_list_user_participations',
    'admin_list_jobs',
    'admin_list_audit',
    'admin_user_beta_usage'
  ];
$$;

commit;
