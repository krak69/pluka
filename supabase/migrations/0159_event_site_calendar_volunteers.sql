-- PLUKA V1 — Le site de l'événement : échéances, dossards, tarif et bénévoles
-- File target: supabase/migrations/0159_event_site_calendar_volunteers.sql
-- Référence : docs/features/EVENT_SITE.md §3.1, §5 · migrations 0049, 0050, 0054, 0056
--
-- POURQUOI
--
-- Le gabarit « Site de course » (2026-12-14) montre les échéances de l'édition et
-- fait suivre au bouton principal le moment des inscriptions. Il affiche aussi,
-- pour chaque épreuve, le nombre de dossards et le tarif, et un bloc bénévoles.
-- Tout est facultatif : un champ vide ne s'affiche pas, rien n'est supposé.
--
-- Les dates sont des instants (`timestamptz`, AGENTS §34) : l'éditeur les saisit
-- en heure locale de l'épreuve, le domaine les convertit.
--
-- Les coordonnées des bénévoles sont affichées telles quelles sur le site public :
-- l'éditeur le dit. Elles ne remplacent pas `contact_email`, qui reste caché.
--
-- `save_event_site` prend un paramètre de plus, `p_edition_calendar`. Les
-- dossards et le tarif voyagent avec les liens d'inscription de chaque épreuve,
-- les bénévoles avec le contenu : un appel d'avant 0159 garde le même sens.

begin;

alter table public.editions
  add column registration_opens_at timestamptz,
  add column registration_closes_at timestamptz,
  add column bib_pickup_starts_at timestamptz,
  add constraint editions_registration_window_check
    check (registration_closes_at is null or registration_opens_at is null
           or registration_closes_at > registration_opens_at);

comment on column public.editions.registration_opens_at is
  'Ouverture des inscriptions, affichée sur le site (EVENT_SITE §3.1). Facultatif.';
comment on column public.editions.registration_closes_at is
  'Clôture des inscriptions, affichée sur le site (EVENT_SITE §3.1). Facultatif.';
comment on column public.editions.bib_pickup_starts_at is
  'Début du retrait des dossards, affiché sur le site (EVENT_SITE §3.1). Facultatif.';

alter table public.races
  add column bib_count integer check (bib_count between 1 and 100000),
  add column price_label text check (char_length(btrim(price_label)) between 1 and 40);

comment on column public.races.bib_count is
  'Nombre de dossards annoncé par l''organisation, affiché sur le site. Facultatif.';
comment on column public.races.price_label is
  'Tarif tel que l''organisation l''écrit (« 45 € », « 38 à 52 € »), affiché sur le site. Facultatif.';

alter table public.event_sites
  add column volunteers_text text check (char_length(volunteers_text) <= 1000),
  add column volunteers_contact_name text check (char_length(volunteers_contact_name) <= 120),
  add column volunteers_email extensions.citext check (
    char_length(volunteers_email) <= 254
    and volunteers_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  add column volunteers_phone text check (volunteers_phone ~ '^\+?[0-9][0-9 .()-]{5,24}$'),
  add column volunteers_photo_path text check (char_length(volunteers_photo_path) <= 512);

comment on column public.event_sites.volunteers_text is
  'Bloc bénévoles du site : sans texte, pas de bloc. Contact, e-mail et téléphone sont publics.';

-- La photo du bloc bénévoles se dépose comme le logo et la couverture.
create or replace function public.set_event_site_image(
  p_event_id uuid,
  p_kind text,
  p_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid := private.assert_can_edit_event_site(p_event_id, 'editor');
begin
  if p_kind not in ('logo', 'cover', 'volunteers') then
    raise exception 'image inconnue' using errcode = '22023';
  end if;

  if p_path is not null and (
    p_path not like p_event_id::text || '/%'
    or p_path ~ '\.\.'
    or lower(p_path) !~ '\.(png|jpe?g|webp)$'
  ) then
    raise exception 'INVALID_ASSET_PATH' using errcode = '22023';
  end if;

  insert into public.event_sites (event_id, updated_by_user_id)
  values (p_event_id, (select auth.uid()))
  on conflict (event_id) do nothing;

  update public.event_sites s set
    logo_path = case when p_kind = 'logo' then p_path else s.logo_path end,
    cover_path = case when p_kind = 'cover' then p_path else s.cover_path end,
    volunteers_photo_path = case when p_kind = 'volunteers' then p_path else s.volunteers_photo_path end,
    updated_by_user_id = (select auth.uid())
  where s.event_id = p_event_id;

  insert into private.audit_logs (actor_user_id, organization_id, action, entity_table, entity_id, after_data)
  values ((select auth.uid()), v_organization_id, 'event_site.image', 'event_sites', p_event_id,
          jsonb_build_object('kind', p_kind, 'path', p_path));
end;
$$;

drop function public.save_event_site(uuid, text, text, text, jsonb, uuid, text, jsonb, jsonb, jsonb);

create function public.save_event_site(
  p_event_id uuid,
  p_accent_color text,
  p_heading_font text,
  p_contact_email text,
  p_sections jsonb,
  p_edition_id uuid default null,
  p_edition_registration_url text default null,
  p_race_registration_urls jsonb default null,
  p_content jsonb default null,
  p_program jsonb default null,
  p_edition_calendar jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid := private.assert_can_edit_event_site(p_event_id, 'editor');
  v_section jsonb;
  v_item jsonb;
  v_race_id uuid;
  v_timezone text;
begin
  if jsonb_typeof(p_sections) is distinct from 'array' then
    raise exception 'blocs de texte attendus en tableau' using errcode = '22023';
  end if;

  if jsonb_array_length(p_sections) > 20 then
    raise exception 'TOO_MANY_SECTIONS' using errcode = '22023';
  end if;

  if p_content is not null then
    if jsonb_typeof(p_content) is distinct from 'object'
      or jsonb_typeof(p_content -> 'figures') is distinct from 'array'
      or jsonb_typeof(p_content -> 'links') is distinct from 'object' then
      raise exception 'contenu du site invalide' using errcode = '22023';
    end if;

    if jsonb_array_length(p_content -> 'figures') > 4 then
      raise exception 'TOO_MANY_FIGURES' using errcode = '22023';
    end if;
  end if;

  for v_section in select * from jsonb_array_elements(p_sections) loop
    if jsonb_typeof(v_section -> 'title') is distinct from 'string'
      or jsonb_typeof(v_section -> 'body') is distinct from 'string' then
      raise exception 'bloc de texte invalide' using errcode = '22023';
    end if;
  end loop;

  if p_program is not null then
    if p_edition_id is null or jsonb_typeof(p_program) is distinct from 'array' then
      raise exception 'programme invalide' using errcode = '22023';
    end if;

    if jsonb_array_length(p_program) > 40 then
      raise exception 'TOO_MANY_PROGRAM_ITEMS' using errcode = '22023';
    end if;
  end if;

  if p_edition_calendar is not null
    and (p_edition_id is null or jsonb_typeof(p_edition_calendar) is distinct from 'object') then
    raise exception 'calendrier de l''édition invalide' using errcode = '22023';
  end if;

  if p_content is not null and p_content ? 'volunteers'
    and jsonb_typeof(p_content -> 'volunteers') not in ('object', 'null') then
    raise exception 'bloc bénévoles invalide' using errcode = '22023';
  end if;

  if p_edition_id is not null then
    if not exists (
      select 1 from public.editions ed where ed.id = p_edition_id and ed.event_id = p_event_id
    ) then
      raise exception 'édition hors de l''événement' using errcode = '22023';
    end if;

    if p_race_registration_urls is not null then
      if jsonb_typeof(p_race_registration_urls) is distinct from 'array' then
        raise exception 'liens d''épreuve attendus en tableau' using errcode = '22023';
      end if;

      for v_item in select * from jsonb_array_elements(p_race_registration_urls) loop
        v_race_id := (v_item ->> 'raceId')::uuid;
        if not exists (
          select 1 from public.races r where r.id = v_race_id and r.edition_id = p_edition_id
        ) then
          raise exception 'épreuve hors de l''édition' using errcode = '22023';
        end if;
      end loop;
    end if;
  end if;

  insert into public.event_sites (event_id, accent_color, heading_font, contact_email, updated_by_user_id)
  values (p_event_id, lower(nullif(btrim(p_accent_color), '')), nullif(p_heading_font, ''),
          nullif(btrim(p_contact_email), ''), (select auth.uid()))
  on conflict (event_id) do update set
    accent_color = excluded.accent_color,
    heading_font = excluded.heading_font,
    contact_email = excluded.contact_email,
    updated_by_user_id = excluded.updated_by_user_id;

  delete from public.event_site_sections s where s.event_id = p_event_id;

  insert into public.event_site_sections (event_id, title, body, moment, topic_key, sort_order)
  select p_event_id, btrim(item ->> 'title'), btrim(item ->> 'body'),
         coalesce(item ->> 'moment', 'before')::public.event_site_moment,
         nullif(item ->> 'topicKey', ''), (ordinality - 1)::smallint
  from jsonb_array_elements(p_sections) with ordinality as t(item, ordinality);

  -- Sans contenu transmis, la présentation, les chiffres et les liens ne bougent pas.
  if p_content is not null then
    update public.event_sites s set
      presentation = nullif(btrim(p_content ->> 'presentation'), ''),
      venue = nullif(btrim(p_content ->> 'venue'), ''),
      results_url = nullif(btrim(p_content -> 'links' ->> 'results'), ''),
      live_url = nullif(btrim(p_content -> 'links' ->> 'live'), ''),
      volunteers_url = nullif(btrim(p_content -> 'links' ->> 'volunteers'), ''),
      newsletter_url = nullif(btrim(p_content -> 'links' ->> 'newsletter'), ''),
      facebook_url = nullif(btrim(p_content -> 'links' ->> 'facebook'), ''),
      instagram_url = nullif(btrim(p_content -> 'links' ->> 'instagram'), ''),
      strava_url = nullif(btrim(p_content -> 'links' ->> 'strava'), ''),
      video_provider = nullif(p_content ->> 'videoProvider', ''),
      video_id = nullif(p_content ->> 'videoId', '')
    where s.event_id = p_event_id;

    -- Un appel d'avant 0159 ne porte pas les bénévoles : ils ne bougent pas.
    if p_content ? 'volunteers' then
      update public.event_sites s set
        volunteers_text = nullif(btrim(p_content -> 'volunteers' ->> 'text'), ''),
        volunteers_contact_name = nullif(btrim(p_content -> 'volunteers' ->> 'contactName'), ''),
        volunteers_email = nullif(btrim(p_content -> 'volunteers' ->> 'email'), ''),
        volunteers_phone = nullif(btrim(p_content -> 'volunteers' ->> 'phone'), '')
      where s.event_id = p_event_id;
    end if;

    delete from public.event_site_figures f where f.event_id = p_event_id;

    insert into public.event_site_figures (event_id, value, label, sort_order)
    select p_event_id, btrim(item ->> 'value'), btrim(item ->> 'label'), (ordinality - 1)::smallint
    from jsonb_array_elements(p_content -> 'figures') with ordinality as t(item, ordinality);
  end if;

  if p_edition_id is not null then
    update public.editions ed
    set registration_url = nullif(btrim(p_edition_registration_url), '')
    where ed.id = p_edition_id
      and ed.registration_url is distinct from nullif(btrim(p_edition_registration_url), '');

    if p_race_registration_urls is not null then
      update public.races r
      set registration_url = nullif(btrim(item ->> 'url'), '')
      from jsonb_array_elements(p_race_registration_urls) as t(item)
      where r.id = (item ->> 'raceId')::uuid
        and r.registration_url is distinct from nullif(btrim(item ->> 'url'), '');

      -- Dossards et tarif : seulement quand l'appel les porte (0159).
      update public.races r
      set bib_count = (item ->> 'bibCount')::integer,
          price_label = nullif(btrim(item ->> 'priceLabel'), '')
      from jsonb_array_elements(p_race_registration_urls) as t(item)
      where r.id = (item ->> 'raceId')::uuid
        and item ? 'bibCount'
        and (r.bib_count is distinct from (item ->> 'bibCount')::integer
          or r.price_label is distinct from nullif(btrim(item ->> 'priceLabel'), ''));
    end if;

    if p_edition_calendar is not null then
      update public.editions ed set
        registration_opens_at = (p_edition_calendar ->> 'registrationOpensAt')::timestamptz,
        registration_closes_at = (p_edition_calendar ->> 'registrationClosesAt')::timestamptz,
        bib_pickup_starts_at = (p_edition_calendar ->> 'bibPickupStartsAt')::timestamptz
      where ed.id = p_edition_id;
    end if;
  end if;

  if p_program is not null then
    -- Le fuseau des épreuves de l'édition ; sans épreuve, celui que `races` prend par défaut.
    select r.timezone into v_timezone
    from public.races r
    where r.edition_id = p_edition_id
    order by r.start_datetime
    limit 1;
    v_timezone := coalesce(v_timezone, 'Europe/Paris');

    delete from public.event_site_program_items p where p.edition_id = p_edition_id;

    insert into public.event_site_program_items (edition_id, starts_at, timezone, title, location)
    select p_edition_id,
           ((item ->> 'day')::date + (item ->> 'time')::time) at time zone v_timezone,
           v_timezone,
           btrim(item ->> 'title'),
           nullif(btrim(item ->> 'location'), '')
    from jsonb_array_elements(p_program) as t(item);
  end if;

  insert into private.audit_logs (actor_user_id, organization_id, action, entity_table, entity_id, after_data)
  values ((select auth.uid()), v_organization_id, 'event_site.save', 'event_sites', p_event_id,
          jsonb_build_object('sections', jsonb_array_length(p_sections),
                             'accentColor', p_accent_color, 'headingFont', p_heading_font,
                             'contentChanged', p_content is not null,
                             'programChanged', p_program is not null,
                             'editionId', p_edition_id,
                             'editionRegistrationUrl', p_edition_registration_url,
                             'raceRegistrationUrls', p_race_registration_urls,
                             'editionCalendar', p_edition_calendar,
                             'volunteersChanged', coalesce(p_content ? 'volunteers', false)));
end;
$$;

comment on function public.save_event_site(uuid, text, text, text, jsonb, uuid, text, jsonb, jsonb, jsonb, jsonb) is
  'Identité, contact, contenu, programme, inscription, échéances et bénévoles d''un site, en une transaction (EVENT_SITE §4, §5). Owner, admin, editor ou admin PLUKA.';

revoke all on function public.save_event_site(uuid, text, text, text, jsonb, uuid, text, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_event_site(uuid, text, text, text, jsonb, uuid, text, jsonb, jsonb, jsonb, jsonb)
  to authenticated;

create or replace function public.event_site_public(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_slug text := lower(btrim(p_slug));
  v_event public.events;
  v_site public.event_sites;
  v_alias_event_id uuid;
  v_edition public.editions;
  v_race_ids uuid[];
begin
  select * into v_event from public.events e where e.slug = v_slug;

  if not found then
    select a.event_id into v_alias_event_id from private.event_slug_aliases a where a.slug = v_slug;
    if v_alias_event_id is not null and private.event_site_is_public(v_alias_event_id) then
      return jsonb_build_object(
        'redirectTo', (select e.slug from public.events e where e.id = v_alias_event_id));
    end if;
    return null;
  end if;

  if not private.event_site_is_public(v_event.id) then
    return null;
  end if;

  select * into v_site from public.event_sites s where s.event_id = v_event.id;

  select * into v_edition
  from public.editions ed
  where ed.event_id = v_event.id and ed.status in ('published', 'completed')
  order by
    (coalesce(ed.end_date, ed.start_date) >= current_date) desc,
    case when coalesce(ed.end_date, ed.start_date) >= current_date then ed.start_date end asc,
    ed.start_date desc
  limit 1;

  select coalesce(array_agg(r.id), '{}') into v_race_ids
  from public.races r
  where v_edition.id is not null
    and r.edition_id = v_edition.id
    and private.race_is_publicly_readable(r.id);

  return jsonb_build_object(
    'event', jsonb_build_object(
      'id', v_event.id,
      'name', v_event.name,
      'slug', v_event.slug,
      'description', v_event.description,
      'city', v_event.city,
      'countryCode', v_event.country_code
    ),
    'appearance', jsonb_build_object(
      'accentColor', v_site.accent_color,
      'headingFont', v_site.heading_font,
      'logoPath', v_site.logo_path,
      'coverPath', v_site.cover_path
    ),
    'presentation', v_site.presentation,
    'venue', v_site.venue,
    'links', jsonb_build_object(
      'results', v_site.results_url,
      'live', v_site.live_url,
      'volunteers', v_site.volunteers_url,
      'newsletter', v_site.newsletter_url,
      'facebook', v_site.facebook_url,
      'instagram', v_site.instagram_url,
      'strava', v_site.strava_url
    ),
    -- Coordonnées que l'organisation choisit d'afficher : publiques par nature (0159).
    'volunteers', case when v_site.volunteers_text is null then null else jsonb_build_object(
      'text', v_site.volunteers_text,
      'contactName', v_site.volunteers_contact_name,
      'email', v_site.volunteers_email,
      'phone', v_site.volunteers_phone,
      'photoPath', v_site.volunteers_photo_path
    ) end,
    'figures', coalesce((
      select jsonb_agg(jsonb_build_object('value', f.value, 'label', f.label) order by f.sort_order)
      from public.event_site_figures f where f.event_id = v_event.id
    ), '[]'::jsonb),
    'hasContact', v_site.contact_email is not null,
    'sections', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', s.title,
        'body', s.body,
        'moment', s.moment,
        'topicKey', s.topic_key
      ) order by s.sort_order)
      from public.event_site_sections s where s.event_id = v_event.id
    ), '[]'::jsonb),
    'gallery', coalesce((
      select jsonb_agg(jsonb_build_object('path', g.path, 'alt', g.alt) order by g.sort_order)
      from public.event_site_gallery g where g.event_id = v_event.id
    ), '[]'::jsonb),
    'video', case when v_site.video_id is null then null else jsonb_build_object(
      'provider', v_site.video_provider,
      'id', v_site.video_id
    ) end,
    'program', coalesce((
      select jsonb_agg(jsonb_build_object(
        'startsAt', p.starts_at,
        'timezone', p.timezone,
        'title', p.title,
        'location', p.location
      ) order by p.starts_at, p.title)
      from public.event_site_program_items p
      where v_edition.id is not null and p.edition_id = v_edition.id
    ), '[]'::jsonb),
    'edition', case when v_edition.id is null then null else jsonb_build_object(
      'id', v_edition.id,
      'year', v_edition.year,
      'slug', v_edition.slug,
      'startDate', v_edition.start_date,
      'endDate', v_edition.end_date,
      'status', v_edition.status,
      'registrationUrl', v_edition.registration_url,
      'registrationOpensAt', v_edition.registration_opens_at,
      'registrationClosesAt', v_edition.registration_closes_at,
      'bibPickupStartsAt', v_edition.bib_pickup_starts_at
    ) end,
    'races', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'slug', r.slug,
        'name', r.name,
        'distanceKm', r.distance_km,
        'elevationGainM', r.elevation_gain_m,
        'startDatetime', r.start_datetime,
        'timezone', r.timezone,
        'startLocationName', r.start_location_name,
        'registrationUrl', r.registration_url,
        'bibCount', r.bib_count,
        'priceLabel', r.price_label
      ) order by r.start_datetime, r.name)
      from public.races r where r.id = any (v_race_ids)
    ), '[]'::jsonb),
    'notices', coalesce((
      select jsonb_agg(n.payload order by n.published_at desc)
      from (
        select rn.published_at, jsonb_build_object(
          'id', rn.id,
          'raceId', rn.race_id,
          'noticeType', rn.notice_type,
          'trustLevel', rn.trust_level,
          'severity', rn.severity,
          'title', rn.title,
          'body', rn.body,
          'publishedAt', rn.published_at
        ) as payload
        from public.race_notices rn
        where rn.race_id = any (v_race_ids)
          and rn.archived_at is null
          and (rn.effective_until is null or rn.effective_until > now())
        order by rn.published_at desc
        limit 20
      ) n
    ), '[]'::jsonb),
    'partners', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', p.name,
        'category', p.category,
        'logoUrl', p.logo_url,
        'websiteUrl', p.website_url
      ) order by p.sort_order, p.name)
      from public.event_partners p
      where v_edition.id is not null and p.edition_id = v_edition.id and p.is_active
    ), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', so.id,
        'title', so.title,
        'sourceType', so.source_type,
        'declaredPublishedAt', so.declared_published_at,
        'url', case when so.source_type = 'url' then so.url end,
        'hasFile', so.storage_path is not null
      ) order by so.declared_published_at desc nulls last, so.title)
      from public.sources so
      where v_edition.id is not null
        and so.edition_id = v_edition.id
        and so.public_download_at is not null
        and so.status <> 'archived'
    ), '[]'::jsonb)
  );
end;
$$;

commit;
