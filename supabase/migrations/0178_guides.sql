-- PLUKA — Guides administrables (0178)
-- Référence : 01_ARCHITECTURE §4.1 · 02_DATA_MODEL §24.4 · 03_PRIVACY_RLS §18.2
--             05_ROUTES_FLOWS §3, §7.1 — décision de Clément du 2026-12-24
--
-- POURQUOI
--
-- Les guides du site public vivaient dans le code : chaque publication passait
-- par un commit. Clément veut les écrire, les publier, les dépublier et les
-- supprimer depuis l'administration.
--
-- 1. `guides` : une ligne par guide. Source `editor` (écrit dans l'admin, texte
--    en JSON de l'éditeur) ou `code` (MDX de `apps/www`, dont la base ne garde
--    que le statut). Le slug se fige à la première publication.
-- 2. Lecture publique : `list_published_guides` et `get_published_guide`,
--    ouvertes à `anon`, ne rendent que des guides publiés. C'est la seule
--    lecture de la base par `apps/www`.
-- 3. Administration : liste, lecture, enregistrement, publication,
--    dépublication, suppression d'un brouillon. `pluka_admin` seul, chaque
--    écriture journalisée dans `private.audit_logs`.
-- 4. `guide-images` : bucket public des images des guides, écrit par
--    l'administration seule.
--
-- Le texte est validé par le domaine (`guideBodySchema`, liste blanche des
-- blocs) ; la base n'en vérifie que la forme générale et la taille.

begin;

-- ============================================================
-- 01. Table
-- ============================================================

create table public.guides (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  source text not null check (source in ('code', 'editor')),
  status text not null default 'draft' check (status in ('draft', 'published')),
  title text check (title is null or char_length(btrim(title)) between 10 and 90),
  h1 text check (h1 is null or char_length(btrim(h1)) between 10 and 140),
  description text check (description is null or char_length(btrim(description)) between 50 and 220),
  body jsonb check (
    body is null
    or (jsonb_typeof(body) = 'object' and body->>'type' = 'doc' and octet_length(body::text) <= 400000)
  ),
  related_label text check (related_label is null or char_length(btrim(related_label)) between 2 and 80),
  related_href text check (related_href is null or related_href ~ '^/[a-z0-9/-]*$'),
  -- La date de relecture affichée (brief SEO §6) : posée à chaque publication.
  reviewed_on date,
  published_at timestamptz,
  -- Une adresse publiée ne change plus : le slug se fige ici.
  first_published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,

  constraint guides_related_pair check ((related_label is null) = (related_href is null)),
  -- Un guide du code n'a ni texte ni référencement en base : `apps/www` les porte.
  constraint guides_code_shape check (
    source = 'editor'
    or (body is null and h1 is null and description is null and related_href is null)
  ),
  -- Un guide de l'éditeur a toujours de quoi être affiché et référencé.
  constraint guides_editor_shape check (
    source = 'code'
    or (title is not null and h1 is not null and description is not null and body is not null)
  ),
  constraint guides_published_dates check (
    status = 'draft' or (reviewed_on is not null and published_at is not null and first_published_at is not null)
  )
);

create index ix_guides_published on public.guides (reviewed_on desc) where status = 'published';

alter table public.guides enable row level security;
-- Aucune policy : la table ne se lit et ne s'écrit que par les fonctions ci-dessous.

-- Les cinq guides écrits dans le code, publiés à ce jour.
insert into public.guides (slug, source, status, title, reviewed_on, published_at, first_published_at)
values
  ('temps-de-passage-trail', 'code', 'published', 'Calculer ses temps de passage en trail : la méthode', date '2026-12-23', now(), now()),
  ('nutrition-ultra-trail', 'code', 'published', 'Nutrition en ultra-trail : combien et quand', date '2026-12-24', now(), now()),
  ('assistance-ultra-trail', 'code', 'published', 'Assistance en ultra-trail : bien briefer ses proches', date '2026-12-24', now(), now()),
  ('barrieres-horaires-trail', 'code', 'published', 'Barrières horaires en trail : calculer sa marge', date '2026-12-24', now(), now()),
  ('sacs-ultra-trail', 'code', 'published', 'Préparer ses sacs pour un ultra-trail', date '2026-12-24', now(), now());

-- ============================================================
-- 02. Lecture publique — guides publiés seulement
-- ============================================================

-- La liste : les guides de l'éditeur publiés, et le statut de chaque guide du
-- code (le site masque un guide du code dépublié). Jamais le texte, jamais un
-- brouillon de l'éditeur.
create function public.list_published_guides()
returns table (
  slug text,
  source text,
  status text,
  title text,
  h1 text,
  description text,
  related_label text,
  related_href text,
  reviewed_on date,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.slug, g.source, g.status,
         case when g.status = 'published' then g.title end,
         case when g.status = 'published' then g.h1 end,
         case when g.status = 'published' then g.description end,
         case when g.status = 'published' then g.related_label end,
         case when g.status = 'published' then g.related_href end,
         case when g.status = 'published' then g.reviewed_on end,
         case when g.status = 'published' then g.updated_at end
  from public.guides g
  where g.status = 'published' or g.source = 'code'
  order by g.reviewed_on desc nulls last, g.slug;
$$;

comment on function public.list_published_guides() is
  'Guides publiés pour le site public, sans leur texte ; statut seul des guides du code (0178, 03_PRIVACY_RLS §18.2).';

create function public.get_published_guide(p_slug text)
returns table (
  slug text,
  title text,
  h1 text,
  description text,
  body jsonb,
  related_label text,
  related_href text,
  reviewed_on date,
  first_published_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.slug, g.title, g.h1, g.description, g.body, g.related_label, g.related_href,
         g.reviewed_on, g.first_published_at, g.updated_at
  from public.guides g
  where g.slug = p_slug and g.source = 'editor' and g.status = 'published';
$$;

comment on function public.get_published_guide(text) is
  'Un guide de l''éditeur publié, avec son texte ; rien pour un brouillon (0178).';

revoke all on function public.list_published_guides() from public;
revoke all on function public.get_published_guide(text) from public;
grant execute on function public.list_published_guides() to anon, authenticated;
grant execute on function public.get_published_guide(text) to anon, authenticated;

-- ============================================================
-- 03. Administration
-- ============================================================

create function public.admin_list_guides()
returns table (
  id uuid,
  slug text,
  source text,
  status text,
  title text,
  reviewed_on date,
  first_published_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_pluka_admin('admin_list_guides');

  return query
  select g.id, g.slug, g.source, g.status, g.title, g.reviewed_on, g.first_published_at, g.updated_at
  from public.guides g
  order by (g.status = 'draft') desc, g.updated_at desc;
end;
$$;

create function public.admin_get_guide(p_guide_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_guide jsonb;
begin
  perform private.assert_pluka_admin('admin_get_guide');

  select jsonb_build_object(
    'id', g.id, 'slug', g.slug, 'source', g.source, 'status', g.status,
    'title', g.title, 'h1', g.h1, 'description', g.description, 'body', g.body,
    'relatedLabel', g.related_label, 'relatedHref', g.related_href,
    'reviewedOn', g.reviewed_on, 'publishedAt', g.published_at,
    'firstPublishedAt', g.first_published_at,
    'createdAt', g.created_at, 'updatedAt', g.updated_at
  ) into v_guide
  from public.guides g where g.id = p_guide_id;

  if v_guide is null then
    raise exception 'guide introuvable' using errcode = 'P0002';
  end if;

  return v_guide;
end;
$$;

-- Créer (`p_guide_id` nul) ou modifier un guide de l'éditeur. Un guide publié
-- reste publié : la modification est en ligne dès l'enregistrement.
create function public.admin_save_guide(
  p_guide_id uuid,
  p_slug text,
  p_title text,
  p_h1 text,
  p_description text,
  p_body jsonb,
  p_related_label text,
  p_related_href text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_old public.guides%rowtype;
  v_id uuid;
begin
  perform private.assert_pluka_admin('admin_save_guide');

  if p_guide_id is null then
    insert into public.guides
      (slug, source, title, h1, description, body, related_label, related_href, created_by, updated_by)
    values
      (p_slug, 'editor', btrim(p_title), btrim(p_h1), btrim(p_description), p_body,
       nullif(btrim(p_related_label), ''), nullif(btrim(p_related_href), ''), v_actor, v_actor)
    returning id into v_id;

    insert into private.audit_logs (actor_user_id, action, entity_table, entity_id, after_data)
    values (v_actor, 'guide.create', 'guides', v_id, jsonb_build_object('slug', p_slug, 'title', p_title));

    return v_id;
  end if;

  select * into v_old from public.guides where id = p_guide_id for update;
  if not found then
    raise exception 'guide introuvable' using errcode = 'P0002';
  end if;

  if v_old.source <> 'editor' then
    raise exception 'un guide du code se modifie dans le code' using errcode = '55000';
  end if;

  if v_old.first_published_at is not null and p_slug <> v_old.slug then
    raise exception 'l''adresse d''un guide deja publie ne change plus' using errcode = '55000';
  end if;

  update public.guides set
    slug = p_slug,
    title = btrim(p_title),
    h1 = btrim(p_h1),
    description = btrim(p_description),
    body = p_body,
    related_label = nullif(btrim(p_related_label), ''),
    related_href = nullif(btrim(p_related_href), ''),
    updated_at = now(),
    updated_by = v_actor
  where id = p_guide_id;

  insert into private.audit_logs (actor_user_id, action, entity_table, entity_id, before_data, after_data)
  values (v_actor, 'guide.update', 'guides', p_guide_id,
          jsonb_build_object('slug', v_old.slug, 'title', v_old.title, 'status', v_old.status),
          jsonb_build_object('slug', p_slug, 'title', p_title));

  return p_guide_id;
end;
$$;

-- Publier ou dépublier, pour les deux sources. Rend le slug, pour que
-- l'administration rafraîchisse la bonne page du site.
create function public.admin_set_guide_status(p_guide_id uuid, p_status text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_old public.guides%rowtype;
begin
  perform private.assert_pluka_admin('admin_set_guide_status');

  if p_status not in ('draft', 'published') then
    raise exception 'statut inconnu' using errcode = '22023';
  end if;

  select * into v_old from public.guides where id = p_guide_id for update;
  if not found then
    raise exception 'guide introuvable' using errcode = 'P0002';
  end if;

  if v_old.status = p_status then
    return v_old.slug;
  end if;

  if p_status = 'published' then
    update public.guides set
      status = 'published',
      reviewed_on = (now() at time zone 'Europe/Paris')::date,
      published_at = now(),
      first_published_at = coalesce(first_published_at, now()),
      updated_at = now(),
      updated_by = v_actor
    where id = p_guide_id;
  else
    update public.guides set
      status = 'draft',
      updated_at = now(),
      updated_by = v_actor
    where id = p_guide_id;
  end if;

  insert into private.audit_logs (actor_user_id, action, entity_table, entity_id, before_data, after_data)
  values (v_actor,
          case when p_status = 'published' then 'guide.publish' else 'guide.unpublish' end,
          'guides', p_guide_id,
          jsonb_build_object('status', v_old.status),
          jsonb_build_object('status', p_status, 'slug', v_old.slug));

  return v_old.slug;
end;
$$;

-- Seul un brouillon de l'éditeur s'efface ; un guide publié se dépublie d'abord,
-- un guide du code ne s'efface pas.
create function public.admin_delete_guide(p_guide_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_old public.guides%rowtype;
begin
  perform private.assert_pluka_admin('admin_delete_guide');

  select * into v_old from public.guides where id = p_guide_id for update;
  if not found then
    raise exception 'guide introuvable' using errcode = 'P0002';
  end if;

  if v_old.source <> 'editor' then
    raise exception 'un guide du code ne se supprime pas : il se depublie' using errcode = '55000';
  end if;

  if v_old.status <> 'draft' then
    raise exception 'un guide publie se depublie avant d''etre supprime' using errcode = '55000';
  end if;

  insert into private.audit_logs (actor_user_id, action, entity_table, entity_id, before_data)
  values (v_actor, 'guide.delete', 'guides', p_guide_id,
          jsonb_build_object('slug', v_old.slug, 'title', v_old.title,
                             'wasPublished', v_old.first_published_at is not null));

  delete from public.guides where id = p_guide_id;

  return v_old.slug;
end;
$$;

comment on function public.admin_list_guides() is 'Tous les guides, brouillons compris (0178). pluka_admin.';
comment on function public.admin_get_guide(uuid) is 'Un guide et son texte (0178). pluka_admin.';
comment on function public.admin_save_guide(uuid, text, text, text, text, jsonb, text, text) is
  'Crée ou modifie un guide de l''éditeur ; slug figé après la première publication (0178). pluka_admin, journalisé.';
comment on function public.admin_set_guide_status(uuid, text) is
  'Publie ou dépublie un guide, des deux sources ; publier pose la date de relecture (0178). pluka_admin, journalisé.';
comment on function public.admin_delete_guide(uuid) is
  'Efface un brouillon de l''éditeur (0178). pluka_admin, journalisé.';

revoke all on function public.admin_list_guides() from public, anon;
revoke all on function public.admin_get_guide(uuid) from public, anon;
revoke all on function public.admin_save_guide(uuid, text, text, text, text, jsonb, text, text) from public, anon;
revoke all on function public.admin_set_guide_status(uuid, text) from public, anon;
revoke all on function public.admin_delete_guide(uuid) from public, anon;
grant execute on function public.admin_list_guides() to authenticated;
grant execute on function public.admin_get_guide(uuid) to authenticated;
grant execute on function public.admin_save_guide(uuid, text, text, text, text, jsonb, text, text) to authenticated;
grant execute on function public.admin_set_guide_status(uuid, text) to authenticated;
grant execute on function public.admin_delete_guide(uuid) to authenticated;

-- ============================================================
-- 04. Images des guides
-- ============================================================

-- Publiques par nature : elles illustrent une page indexée. 5 Mo, formats web.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guide-images', 'guide-images', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do nothing;

create policy guide_images__insert__pluka_admin on storage.objects
  for insert to authenticated
  with check (bucket_id = 'guide-images' and (select private.is_pluka_admin()));

create policy guide_images__delete__pluka_admin on storage.objects
  for delete to authenticated
  using (bucket_id = 'guide-images' and (select private.is_pluka_admin()));

commit;
