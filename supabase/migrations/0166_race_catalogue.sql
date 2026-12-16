-- PLUKA V1 — Catalogue des courses et demandes des coureurs
-- File target: supabase/migrations/0166_race_catalogue.sql
-- Référence : 00_PRODUCT_SPEC §4.2 · 05_ROUTES_FLOWS §5.3 · 03_PRIVACY_RLS §18.1
--
-- POURQUOI
--
-- Un coureur ne trouvait sa course que si PLUKA en avait déjà préparé la fiche.
-- Décision du 2026-12-16 : PLUKA connaît d'avance les principales courses, avec
-- le minimum — nom, ville, pays, mois habituel, site officiel. Une course du
-- catalogue n'a ni édition ni épreuve : ce n'est pas une fiche, c'est une
-- course que PLUKA sait nommer. Le coureur qui la choisit la demande ; PLUKA
-- prépare la fiche, un humain la valide, et le Plan s'ouvre à la publication.
--
-- 1. `race_search_key` : nom replié sans casse, sans accents, sans espaces ni
--    ponctuation. « saintelyon » trouve « SaintéLyon », « mont blanc » trouve
--    « Mont-Blanc ».
-- 2. `race_catalogue_entries` : le catalogue. Lisible par tout compte connecté
--    (aucune donnée personnelle), écrit par l'administration seule.
-- 3. `race_requests` : les demandes. Chacune appartient à son coureur, qui seul
--    la lit ; elles s'écrivent par deux fonctions, jamais par la table.
-- 4. `search_events` : la recherche des événements, repliée de la même façon,
--    sous les droits de l'appelant (RLS des événements inchangée).
-- 5. `admin_import_race_catalogue`, `admin_list_race_catalogue` : import d'un
--    fichier et liste, réservés à l'administration, l'import journalisé.

begin;

-- ============================================================
-- 01. Clé de recherche
-- ============================================================

create function public.race_search_key(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(public.nutrition_search_fold(p_text), '[^a-z0-9]', '', 'g');
$$;

comment on function public.race_search_key(text) is
  'Nom de course replié : casse, accents, espaces et ponctuation ignorés (0166).';

-- ============================================================
-- 02. Catalogue
-- ============================================================

create table public.race_catalogue_entries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  search_key text generated always as (public.race_search_key(name)) stored,
  city text check (city is null or char_length(btrim(city)) between 1 and 120),
  country_code char(2) check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  -- Le mois où la course a lieu d'habitude : de quoi reconnaître la bonne
  -- course, pas une date d'édition. L'édition à venir est l'affaire de la fiche.
  usual_month smallint check (usual_month is null or usual_month between 1 and 12),
  website_url text check (website_url is null or website_url ~* '^https?://[^\s]+$'),
  -- La fiche PLUKA, quand elle existe. La course quitte alors le catalogue
  -- dans la recherche : c'est la fiche qui s'affiche.
  event_id uuid references public.events(id) on delete set null,
  -- D'où vient la ligne (« Liste principale 2027 », « Candidats bêta »…).
  import_label text check (import_label is null or char_length(import_label) <= 120),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

create unique index ux_race_catalogue_entries_identity
  on public.race_catalogue_entries (search_key, coalesce(country_code, ''));
create index ix_race_catalogue_entries_event on public.race_catalogue_entries (event_id);

alter table public.race_catalogue_entries enable row level security;

create policy race_catalogue_entries__select__authenticated on public.race_catalogue_entries
  for select to authenticated using (true);

-- ============================================================
-- 03. Demandes des coureurs
-- ============================================================

create table public.race_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  catalogue_entry_id uuid references public.race_catalogue_entries(id) on delete set null,
  -- « Ma course n'est pas sur PLUKA » : ce que le coureur en dit.
  requested_name text check (requested_name is null or char_length(btrim(requested_name)) between 2 and 160),
  requested_website text check (requested_website is null or requested_website ~* '^https?://[^\s]+$'),
  requested_month date,
  status text not null default 'pending' check (status in ('pending', 'ready', 'declined')),
  event_id uuid references public.events(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint race_requests_subject check (catalogue_entry_id is not null or requested_name is not null)
);

create unique index ux_race_requests_user_entry
  on public.race_requests (user_id, catalogue_entry_id)
  where catalogue_entry_id is not null;
create index ix_race_requests_user on public.race_requests (user_id, created_at desc);
create index ix_race_requests_entry on public.race_requests (catalogue_entry_id);

alter table public.race_requests enable row level security;

create policy race_requests__select__own on public.race_requests
  for select to authenticated using (user_id = (select auth.uid()));

-- Le plafond de demandes nouvelles par compte et par 24 h : de quoi demander
-- ses courses de la saison, pas de quoi remplir la file de l'équipe.
-- Le verrou sérialise deux demandes simultanées du même compte : le compte
-- lu est celui de la transaction qui écrit.
create function private.race_request_limited(p_user uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('race_request:' || p_user::text, 0));

  return (select count(*) from public.race_requests r
          where r.user_id = p_user and r.created_at > now() - interval '24 hours') >= 10;
end;
$$;

revoke all on function private.race_request_limited(uuid) from public, anon, authenticated;

-- Rend `requested` (y compris pour une course déjà demandée) ou `limited`.
create function public.request_catalogue_race(p_entry_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  if not exists (select 1 from public.race_catalogue_entries e where e.id = p_entry_id) then
    raise exception 'course inconnue du catalogue' using errcode = 'P0002';
  end if;

  -- Demander deux fois la même course n'en crée pas une seconde.
  select r.id into v_id
  from public.race_requests r
  where r.user_id = v_user and r.catalogue_entry_id = p_entry_id;

  if v_id is not null then
    return 'requested';
  end if;

  if private.race_request_limited(v_user) then
    return 'limited';
  end if;

  insert into public.race_requests (user_id, catalogue_entry_id)
  values (v_user, p_entry_id)
  on conflict do nothing;

  return 'requested';
end;
$$;

create function public.request_unlisted_race(
  p_name text,
  p_website text default null,
  p_month date default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_website text := nullif(btrim(coalesce(p_website, '')), '');
begin
  if v_user is null then
    raise exception 'session requise' using errcode = '42501';
  end if;

  if v_name is null or char_length(v_name) not between 2 and 160 then
    raise exception 'nom de course vide ou trop long' using errcode = '22023';
  end if;

  if v_website is not null and v_website !~* '^https?://[^\s]+$' then
    raise exception 'adresse de site invalide' using errcode = '22023';
  end if;

  if private.race_request_limited(v_user) then
    return 'limited';
  end if;

  insert into public.race_requests (user_id, requested_name, requested_website, requested_month)
  values (
    v_user,
    v_name,
    v_website,
    case when p_month is null then null else date_trunc('month', p_month)::date end
  );

  return 'requested';
end;
$$;

revoke all on function public.request_catalogue_race(uuid) from public, anon;
revoke all on function public.request_unlisted_race(text, text, date) from public, anon;
grant execute on function public.request_catalogue_race(uuid) to authenticated;
grant execute on function public.request_unlisted_race(text, text, date) to authenticated;

-- ============================================================
-- 04. Recherche
-- ============================================================

-- Sous les droits de l'appelant : la RLS des événements décide de ce qui sort,
-- exactement comme la recherche `ilike` qu'elle remplace.
create function public.search_events(p_query text, p_limit integer default 20)
returns setof public.events
language sql
stable
security invoker
set search_path = ''
as $$
  select e.*
  from public.events e
  where char_length(public.race_search_key(p_query)) >= 2
    and public.race_search_key(e.name) like '%' || public.race_search_key(p_query) || '%'
  order by e.name
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- Les courses du catalogue qui n'ont pas encore de fiche, et si le coureur
-- les a déjà demandées.
create function public.search_race_catalogue(p_query text, p_limit integer default 10)
returns table (
  id uuid,
  name text,
  city text,
  country_code char(2),
  usual_month smallint,
  website_url text,
  requested boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.name, c.city, c.country_code, c.usual_month, c.website_url,
         exists (
           select 1 from public.race_requests r
           where r.catalogue_entry_id = c.id and r.user_id = (select auth.uid())
         )
  from public.race_catalogue_entries c
  where c.event_id is null
    and char_length(public.race_search_key(p_query)) >= 2
    and c.search_key like '%' || public.race_search_key(p_query) || '%'
  order by c.name
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

revoke all on function public.search_events(text, integer) from public;
revoke all on function public.search_race_catalogue(text, integer) from public, anon;
grant execute on function public.search_events(text, integer) to anon, authenticated;
grant execute on function public.search_race_catalogue(text, integer) to authenticated;

-- ============================================================
-- 05. Administration
-- ============================================================

-- Une ligne déjà connue (même nom replié, même pays) est laissée telle
-- quelle : réimporter un fichier ne duplique rien et n'écrase rien.
create function public.admin_import_race_catalogue(p_entries jsonb, p_label text default null)
returns table (inserted integer, skipped integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_inserted integer;
  v_label text := nullif(btrim(coalesce(p_label, '')), '');
begin
  perform private.assert_pluka_admin('admin_import_race_catalogue');

  if jsonb_typeof(p_entries) <> 'array' then
    raise exception 'liste de courses attendue' using errcode = '22023';
  end if;

  v_total := jsonb_array_length(p_entries);
  if v_total > 2000 then
    raise exception 'au plus 2 000 courses par import' using errcode = '22023';
  end if;

  with rows as (
    select
      btrim(e->>'name') as name,
      nullif(btrim(coalesce(e->>'city', '')), '') as city,
      nullif(upper(btrim(coalesce(e->>'countryCode', ''))), '') as country_code,
      (nullif(e->>'usualMonth', ''))::smallint as usual_month,
      nullif(btrim(coalesce(e->>'websiteUrl', '')), '') as website_url
    from jsonb_array_elements(p_entries) e
  ),
  added as (
    insert into public.race_catalogue_entries
      (name, city, country_code, usual_month, website_url, import_label, created_by)
    select r.name, r.city, r.country_code, r.usual_month, r.website_url, v_label, (select auth.uid())
    from rows r
    on conflict (search_key, coalesce(country_code, '')) do nothing
    returning 1
  )
  select count(*)::integer into v_inserted from added;

  perform private.record_audit(
    'race_catalogue.import',
    'race_catalogue_entries',
    null,
    jsonb_build_object('label', v_label, 'inserted', v_inserted, 'skipped', v_total - v_inserted)
  );

  return query select v_inserted, v_total - v_inserted;
end;
$$;

create function public.admin_list_race_catalogue(p_query text default null, p_limit integer default 200)
returns table (
  id uuid,
  name text,
  city text,
  country_code char(2),
  usual_month smallint,
  website_url text,
  event_id uuid,
  event_name text,
  import_label text,
  created_at timestamptz,
  requests bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_pluka_admin('admin_list_race_catalogue');

  return query
  select c.id, c.name, c.city, c.country_code, c.usual_month, c.website_url,
         c.event_id, e.name, c.import_label, c.created_at,
         (select count(*) from public.race_requests r where r.catalogue_entry_id = c.id)
  from public.race_catalogue_entries c
  left join public.events e on e.id = c.event_id
  where nullif(btrim(coalesce(p_query, '')), '') is null
     or c.search_key like '%' || public.race_search_key(p_query) || '%'
  order by c.name
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end;
$$;

revoke all on function public.admin_import_race_catalogue(jsonb, text) from public, anon;
revoke all on function public.admin_list_race_catalogue(text, integer) from public, anon;
grant execute on function public.admin_import_race_catalogue(jsonb, text) to authenticated;
grant execute on function public.admin_list_race_catalogue(text, integer) to authenticated;

commit;
