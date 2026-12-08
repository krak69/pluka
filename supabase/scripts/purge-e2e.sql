-- PLUKA — effacer les mondes laissés par les suites e2e, en local seulement.
--
-- Les suites e2e (packages/domain/tests/*.e2e.test.ts, apps/worker/tests/*.e2e.test.ts)
-- construisent un référentiel réel qu'elles ne peuvent pas démonter : instantanés
-- et versions publiées sont immuables par trigger (fixtures/e2e-marker.ts). Elles
-- le marquent : slug `e2e-test-…`, nom `[e2e] …`, comptes en `@….test`.
--
-- Ce script efface ces mondes et rien d'autre, dans une seule transaction, en
-- coupant les triggers métier le temps de l'effacement (les clés étrangères
-- restent actives). Il exige le rôle postgres : jamais sur une base distante.
--
--   docker exec -i supabase_db_web psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/scripts/purge-e2e.sql
--
-- Les suites du worker consomment les files pgmq : arrêter le worker de dev
-- (`pnpm dev`) avant de les lancer, sinon il traite leurs messages à leur place.

begin;

create temp table e2e_events on commit drop as
  select e.id from public.events e
  left join public.organizations o on o.id = e.organization_id
  where e.slug like 'e2e-test-%' or o.slug like 'e2e-test-%';
create temp table e2e_editions on commit drop as
  select ed.id from public.editions ed where ed.event_id in (select id from e2e_events);
create temp table e2e_orgs on commit drop as
  select o.id from public.organizations o where o.slug like 'e2e-test-%';
create temp table e2e_users on commit drop as
  select u.id from auth.users u where u.email ~ '@[a-z0-9-]+\.test$';

do $$
declare t record;
begin
  for t in
    select distinct c.oid::regclass as rel
    from pg_trigger g
    join pg_class c on c.oid = g.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where not g.tgisinternal and n.nspname in ('public', 'private')
  loop
    execute format('alter table %s disable trigger user', t.rel);
  end loop;
end $$;

-- Les participations d'abord : leurs Plans tiennent aux versions de faits de la course.
delete from public.participant_races
  where race_id in (select r.id from public.races r where r.edition_id in (select id from e2e_editions));
delete from public.races where edition_id in (select id from e2e_editions);
delete from public.sources
  where edition_id in (select id from e2e_editions)
     or organization_id in (select id from e2e_orgs);
delete from public.events where id in (select id from e2e_events);
delete from public.organizations where id in (select id from e2e_orgs);
delete from auth.users where id in (select id from e2e_users);

do $$
declare t record;
begin
  for t in
    select distinct c.oid::regclass as rel
    from pg_trigger g
    join pg_class c on c.oid = g.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where not g.tgisinternal and n.nspname in ('public', 'private')
  loop
    execute format('alter table %s enable trigger user', t.rel);
  end loop;
end $$;

-- Les files pgmq aussi : un message qui vise un monde effacé ferait dérailler
-- le passage suivant des suites du worker. Toutes les files `pluka_*` sont
-- vidées, y compris un travail local en attente : à relancer au besoin.
select pgmq.purge_queue(queue_name) from pgmq.list_queues() where queue_name like 'pluka\_%';

select
  (select count(*) from e2e_events) as events,
  (select count(*) from e2e_orgs) as organizations,
  (select count(*) from e2e_users) as users;

commit;
