-- PLUKA — Brief organisateur : une publication le réécrit
-- Référence : 00_PRODUCT_SPEC §27, §34.2 ; migrations 0131 (Brief), 0134
-- (un run terminé le régénère), 0140 (réponse officielle), 0141 (sujets
-- participants).
--
-- Le Brief est enregistré : il se réécrit au-delà d'une heure, chaque nuit, et
-- après une analyse Race Intelligence. Une information publiée ne le
-- réécrivait pas : une réponse officielle à un thème restait annoncée « sans
-- réponse publiée » jusqu'à une heure. Chaque acte de publication réécrit
-- désormais le Brief de l'édition, s'il existe déjà.

begin;

/*
 * Déclenchée à l'engagement de la transaction (contrainte différée) : le fait
 * et sa version sont alors écrits. Un Brief qui ne se réécrit pas ne doit pas
 * faire perdre la publication : il le sera à l'ouverture ou la nuit.
 */
create function private.publication_refresh_organizer_brief()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_edition uuid;
begin
  select r.edition_id into v_edition
  from public.races r
  where r.id = new.race_id
    and exists (select 1 from public.organizer_briefs b
                where b.edition_id = r.edition_id and b.race_id is null);
  if v_edition is not null then
    begin
      perform private.write_organizer_brief(v_edition);
    exception when others then
      raise warning 'Brief non réécrit après la publication % : %', new.id, sqlerrm;
    end;
  end if;
  return null;
end;
$$;

revoke all on function private.publication_refresh_organizer_brief() from public, anon, authenticated;

comment on function private.publication_refresh_organizer_brief() is
  'Brief (0142) : une information publiée réécrit le Brief de l''édition, s''il existe déjà, à l''engagement de la transaction.';

create constraint trigger trg_publication_refresh_organizer_brief
  after insert on private.fact_publication_acts
  deferrable initially deferred
  for each row
  when (new.action in ('publish', 'edit_and_publish'))
  execute function private.publication_refresh_organizer_brief();

commit;
