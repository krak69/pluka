import type {
  AidNoteRecord,
  AidStationItemRecord,
  CourseWaypointRecord,
  PublishedRaceFactRecord,
  RaceCutoffRecord,
  RaceWaypointRecord,
} from '@pluka/db';
import { AID_KIND_LABELS, equipmentValueOf } from '@pluka/domain';
import { Divider, EmptyState, MicroLabel, SourceDrawer, TrustBadge } from '@pluka/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Icon } from '@/components/icon';
import { discussionCount, type PointCommunity } from '@/lib/community-format';

/**
 * L'information officielle d'une course — 06_DESIGN_SYSTEM.md §85, §86.
 *
 * Partagé par la fiche épreuve publique et l'onglet « La course » du coureur :
 * c'est le même contenu, lu par le même use case.
 *
 * Chaque fact porte son niveau de confiance et sa provenance. §85 : « chaque
 * information importante doit pouvoir répondre : d'où vient-elle ». Le tiroir
 * de source en donne le document, la page, l'article et un extrait — §86 : « un
 * extrait, pas le document ».
 *
 * Un fact sans source principale existe : une saisie organisateur directe n'en
 * a pas. L'écran le dit au lieu de laisser croire à une provenance.
 */

/* Libellés du référentiel `waypoint_type` — 02_DATA_MODEL §6.6. */
const WAYPOINT_LABELS: Readonly<Record<RaceWaypointRecord['waypointType'], string>> = {
  start: 'Départ',
  aid_station: 'Ravitaillement',
  water: 'Point d’eau',
  checkpoint: 'Point de contrôle',
  cutoff: 'Barrière',
  assistance: 'Zone d’assistance',
  summit: 'Sommet',
  pass: 'Col',
  finish: 'Arrivée',
  other: 'Point de passage',
};

const CUTOFF_LABELS: Readonly<Record<RaceCutoffRecord['cutoffType'], string>> = {
  hard: 'Stricte',
  soft: 'Indicative',
};

/* Libellés du référentiel `source_type`. Le tiroir affiche un mot, pas un enum. */
const SOURCE_TYPE_LABELS: Readonly<
  Record<NonNullable<PublishedRaceFactRecord['source']>['sourceType'], string>
> = {
  url: 'Site officiel',
  pdf: 'Document PDF',
  gpx: 'Trace GPX',
  file: 'Fichier',
  manual: 'Relevé PLUKA',
  organizer_input: 'Saisie de l’organisation',
};

/* Libellés du référentiel `fact_category`, au complet. */
const CATEGORY_LABELS: Readonly<Record<PublishedRaceFactRecord['category'], string>> = {
  general: 'Général',
  start: 'Départ',
  bib: 'Dossard',
  course: 'Parcours',
  gpx: 'Trace GPX',
  aid: 'Ravitaillement',
  cutoff: 'Barrières horaires',
  // Obligatoire, conditionnel ou recommandé : chaque élément le dit (0045, §82).
  equipment: 'Matériel',
  assistance: 'Assistance',
  bag: 'Sacs',
  transport: 'Transport',
  safety: 'Sécurité',
  withdrawal: 'Abandon',
  rules: 'Règlement',
  contact: 'Contact',
  weather: 'Météo',
  other: 'Autres informations',
};

/**
 * Ordre d'affichage : ce qu'un coureur cherche en premier.
 *
 * Les barrières et le matériel obligatoire d'abord — ce sont les deux
 * informations qui peuvent l'empêcher de partir.
 */
const CATEGORY_ORDER: readonly PublishedRaceFactRecord['category'][] = [
  'cutoff',
  'equipment',
  'start',
  'assistance',
  'aid',
  'bag',
  'course',
  'gpx',
  'bib',
  'transport',
  'safety',
  'withdrawal',
  'weather',
  'rules',
  'contact',
  'general',
  'other',
];

/** Valeur affichable d'un fact. Aucune n'est reformulée ni arrondie. */
function factValue(fact: PublishedRaceFactRecord): string {
  if (fact.valueText !== null) return fact.valueText;

  if (fact.valueNumber !== null) {
    return fact.unit === null
      ? String(fact.valueNumber)
      : `${String(fact.valueNumber)} ${fact.unit}`;
  }

  // Un `value_json` est une structure : l'écran ne la met pas en forme au
  // hasard. Il dit qu'elle est détaillée et laisse la source parler.
  return 'valeur détaillée';
}

function pageLabel(fact: PublishedRaceFactRecord): string | undefined {
  const source = fact.source;
  if (source === null || source.pageStart === null) return undefined;

  return source.pageEnd === null || source.pageEnd === source.pageStart
    ? `page ${String(source.pageStart)}`
    : `pages ${String(source.pageStart)} à ${String(source.pageEnd)}`;
}

/**
 * L'exigence d'un matériel, dite en toutes lettres. SOURCES_EXTRACTION §82 :
 * un « recommandé » ne se lit jamais comme « obligatoire » ; une exigence
 * que la source ne précise pas reste dite comme telle.
 */
const REQUIREMENT_LABELS = {
  mandatory: 'Obligatoire',
  conditional: 'Conditionnel',
  recommended: 'Recommandé',
} as const;

function EquipmentRequirement({ fact }: { readonly fact: PublishedRaceFactRecord }) {
  const value = equipmentValueOf(fact.valueJson);

  return (
    <>
      <p className="rp-fact-row-requirement">
        <strong>
          {value.requirement === null
            ? 'Exigence non précisée par la source'
            : REQUIREMENT_LABELS[value.requirement]}
        </strong>
        {value.requirement === 'conditional' && value.condition !== null
          ? ` — ${value.condition}`
          : ''}
      </p>
      {value.detail === null ? null : <p className="rp-fact-row-detail">{value.detail}</p>}
    </>
  );
}

function FactRow({ fact }: { readonly fact: PublishedRaceFactRecord }) {
  const source = fact.source;
  const page = pageLabel(fact);
  const equipment = fact.category === 'equipment';
  // Une vague (0081) porte une clé technique : son nom est dans la valeur.
  const wave = fact.factKey.startsWith('start/wave/');
  // Une réponse publiée depuis les questions des participants (0140) : sa clé est technique.
  const answer = fact.factKey.startsWith('answer/');

  return (
    <div className="rp-fact-row">
      <div className="rp-fact-row-head">
        {/* Un matériel se nomme par son nom, pas par sa clé technique. */}
        <span className="rp-fact-row-key">
          {equipment
            ? 'Matériel'
            : wave
              ? 'Vague de départ'
              : answer
                ? 'Réponse de l’organisation'
                : fact.factKey}
        </span>
        <TrustBadge level={fact.trustLevel} />
      </div>

      <p className="rp-fact-row-value">{factValue(fact)}</p>
      {equipment ? <EquipmentRequirement fact={fact} /> : null}

      {source === null ? (
        <p className="rp-fact-row-nosource">
          Information fournie directement par l’organisation, sans document de référence.
        </p>
      ) : (
        <SourceDrawer
          type={SOURCE_TYPE_LABELS[source.sourceType]}
          {...(source.title === null ? {} : { title: source.title })}
          {...(page === undefined ? {} : { pageLabel: page })}
          {...(source.articleLabel === null
            ? source.sectionLabel === null
              ? {}
              : { sectionLabel: source.sectionLabel }
            : { sectionLabel: source.articleLabel })}
          {...(source.excerpt === null ? {} : { excerpt: source.excerpt })}
          {...(source.declaredPublishedAt === null
            ? {}
            : { date: source.declaredPublishedAt.slice(0, 10) })}
          {...(source.url === null ? {} : { href: source.url })}
          trustLevel={fact.trustLevel}
        />
      )}
    </div>
  );
}

/** Le type du point, le drop bag et l'assistance quand l'organisation les accepte (0094, 0098). */
/** Les discussions d'un point, sous sa ligne, quand il en a (AC-COM-04 : distinctes du fait officiel). */
function WaypointCommunity({ point }: { readonly point: PointCommunity | undefined }) {
  if (point === undefined || point.count === 0) return null;
  return (
    <Link href={point.listHref} className="rp-waypoint-community">
      <Icon name="ChatsCircle" size={14} />
      Communauté · {discussionCount(point.count)}
    </Link>
  );
}

function WaypointType({ waypoint }: { readonly waypoint: CourseWaypointRecord }) {
  return (
    <>
      {WAYPOINT_LABELS[waypoint.waypointType]}
      {waypoint.dropBagAllowed ? <span className="rp-waypoint-drop-bag"> · Drop bag</span> : null}
      {waypoint.assistanceAllowed ? (
        <span className="rp-waypoint-drop-bag"> · Assistance</span>
      ) : null}
    </>
  );
}

/** Les points où l'on attend un contenu de ravitaillement. */
const AID_WAYPOINT_TYPES = new Set(['aid_station', 'water', 'assistance']);

/**
 * Ce que propose un point (0110) : annoncé par l'organisation, sinon « non
 * communiqué » — et, pour le coureur, sa note, jamais présentée comme officielle.
 */
function AidContent({
  waypoint,
  items,
  note,
}: {
  readonly waypoint: CourseWaypointRecord;
  readonly items: readonly AidStationItemRecord[];
  readonly note: AidNoteRecord | null;
}) {
  const expected = AID_WAYPOINT_TYPES.has(waypoint.waypointType) || waypoint.assistanceAllowed;
  if (items.length === 0 && note === null && !expected) return null;
  const noted = note === null ? [] : note.kinds.map((kind) => AID_KIND_LABELS[kind]);
  return (
    <span className="rp-waypoint-aid">
      {items.length > 0 ? (
        <span>Au ravito : {items.map((item) => item.label).join(' · ')}</span>
      ) : (
        <span className="rp-waypoint-aid-unknown">Contenu non communiqué par l’organisation</span>
      )}
      {note === null || items.length > 0 ? null : (
        <span className="rp-waypoint-aid-note">
          Ta note : {[...noted, ...(note.note === null ? [] : [note.note])].join(' · ')}
        </span>
      )}
    </span>
  );
}

export interface RaceFactsProps {
  readonly facts: readonly PublishedRaceFactRecord[];
  readonly cutoffs: readonly RaceCutoffRecord[];
  readonly waypoints: readonly CourseWaypointRecord[];
  readonly timezone: string;
  /**
   * Mise en page du prototype (`tab: 'course'`) : un sommaire des rubriques à
   * gauche, une carte par rubrique à droite. Ce qui précède les rubriques —
   * un résumé de l'épreuve — arrive par `lead`.
   */
  readonly indexed?: boolean;
  readonly lead?: ReactNode;
  /** Ce que proposent les ravitaillements (0110) ; absent, la liste n'en dit rien. */
  readonly aidItems?: readonly AidStationItemRecord[];
  /** Les notes du coureur sur ses ravitaillements, sur son onglet « La course ». */
  readonly aidNotes?: readonly AidNoteRecord[];
  /**
   * La Communauté de la course, sur l'onglet « La course » du coureur
   * seulement : une fiche publique ne la reçoit jamais (03_PRIVACY_RLS §53).
   */
  readonly community?:
    | {
        readonly points: Readonly<Record<string, PointCommunity>>;
        readonly askHref: string;
      }
    | undefined;
}

export function RaceFacts({
  facts,
  cutoffs,
  waypoints,
  timezone,
  indexed = false,
  lead,
  aidItems,
  aidNotes = [],
  community,
}: RaceFactsProps) {
  const byWaypointId = new Map(waypoints.map((waypoint) => [waypoint.id, waypoint]));

  const grouped = CATEGORY_ORDER.map((category) => ({
    category,
    entries: facts.filter((fact) => fact.category === category),
  })).filter((group) => group.entries.length > 0);

  if (indexed) {
    const sections = [
      { id: 'rf-points', label: 'Points de passage' },
      { id: 'rf-barrieres', label: 'Barrières horaires' },
      ...grouped.map((group) => ({
        id: `rf-${group.category}`,
        label: CATEGORY_LABELS[group.category],
      })),
    ];

    return (
      <div className="rf-layout">
        <nav className="rf-index" aria-label="Rubriques de la course">
          <ul>
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="rf-sections">
          {lead}

          <section id="rf-points" className="rf-card" aria-labelledby="rf-points-title">
            <h2 id="rf-points-title" className="rf-card-title">
              Points de passage
            </h2>
            {waypoints.length === 0 ? (
              <p className="rf-empty">
                Le parcours de cette épreuve n’a pas encore été importé ni saisi par l’organisation.
              </p>
            ) : (
              <ol className="rp-waypoints">
                {waypoints.map((waypoint) => (
                  <li key={waypoint.id} className="rp-waypoint">
                    <span className="rp-waypoint-km">{waypoint.distanceKm.toFixed(1)} km</span>
                    <span className="rp-waypoint-name">{waypoint.name}</span>
                    <span className="rp-waypoint-type">
                      <WaypointType waypoint={waypoint} />
                    </span>
                    <span className="rp-waypoint-alt">
                      {waypoint.altitudeM === null ? '—' : `${String(waypoint.altitudeM)} m`}
                    </span>
                    {aidItems === undefined ? null : (
                      <AidContent
                        waypoint={waypoint}
                        items={aidItems.filter((item) => item.waypointId === waypoint.id)}
                        note={aidNotes.find((entry) => entry.waypointId === waypoint.id) ?? null}
                      />
                    )}
                    <WaypointCommunity point={community?.points[waypoint.id]} />
                  </li>
                ))}
              </ol>
            )}
            {community === undefined ? null : (
              <p className="rp-community-ask">
                Une question sur un point du parcours ?{' '}
                <Link href={community.askHref} className="pk-link">
                  Pose-la aux participants
                </Link>{' '}
                — des conseils de terrain, pas une information officielle.
              </p>
            )}
          </section>

          <section id="rf-barrieres" className="rf-card" aria-labelledby="rf-barrieres-title">
            <h2 id="rf-barrieres-title" className="rf-card-title">
              Barrières horaires
            </h2>
            {cutoffs.length === 0 ? (
              <p className="rf-empty">
                Les barrières de cette épreuve n’ont pas encore été validées par l’organisation.
              </p>
            ) : (
              <ul className="rp-cutoffs">
                {cutoffs.map((cutoff) => {
                  const waypoint = byWaypointId.get(cutoff.raceWaypointId);
                  return (
                    <li key={cutoff.id} className="rp-cutoff">
                      <span className="rp-cutoff-where">{waypoint?.name ?? 'Point inconnu'}</span>
                      <span className="rp-cutoff-when">
                        {new Intl.DateTimeFormat('fr-FR', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                          timeZone: timezone,
                        }).format(new Date(cutoff.cutoffDatetime))}
                      </span>
                      <span className="rp-cutoff-type">{CUTOFF_LABELS[cutoff.cutoffType]}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {grouped.length === 0 ? (
            <section className="rf-card">
              <h2 className="rf-card-title">Informations officielles</h2>
              <p className="rf-empty">
                Les documents de cette épreuve n’ont pas encore été analysés, ou leurs informations
                attendent la validation de l’organisation.
              </p>
            </section>
          ) : (
            grouped.map((group) => (
              <section
                key={group.category}
                id={`rf-${group.category}`}
                className="rf-card"
                aria-labelledby={`rf-${group.category}-title`}
              >
                <h2 id={`rf-${group.category}-title`} className="rf-card-title">
                  {CATEGORY_LABELS[group.category]}
                </h2>
                <div className="rp-fact-list">
                  {group.entries.map((fact) => (
                    <FactRow key={fact.factId} fact={fact} />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="rp-information">
      <section>
        <MicroLabel>Points de passage</MicroLabel>

        {waypoints.length === 0 ? (
          <EmptyState
            title="Aucun point de passage publié."
            detail="Le parcours de cette épreuve n’a pas encore été importé ni saisi par l’organisation."
          >
            <p>
              Les ravitaillements, bases de vie et points de contrôle apparaîtront ici avec leur
              kilométrage.
            </p>
          </EmptyState>
        ) : (
          <ol className="rp-waypoints">
            {waypoints.map((waypoint) => (
              <li key={waypoint.id} className="rp-waypoint">
                <span className="rp-waypoint-km">{waypoint.distanceKm.toFixed(1)} km</span>
                <span className="rp-waypoint-name">{waypoint.name}</span>
                <span className="rp-waypoint-type">
                  <WaypointType waypoint={waypoint} />
                </span>
                <span className="rp-waypoint-alt">
                  {waypoint.altitudeM === null ? '—' : `${String(waypoint.altitudeM)} m`}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <Divider spaced />

      <section>
        <MicroLabel>Barrières horaires</MicroLabel>

        {cutoffs.length === 0 ? (
          <EmptyState
            title="Aucune barrière horaire publiée."
            detail="Les barrières de cette épreuve n’ont pas encore été validées par l’organisation."
          >
            <p>
              Une barrière publiée ici porte l’heure officielle et le point auquel elle s’applique.
            </p>
          </EmptyState>
        ) : (
          <ul className="rp-cutoffs">
            {cutoffs.map((cutoff) => {
              const waypoint = byWaypointId.get(cutoff.raceWaypointId);

              return (
                <li key={cutoff.id} className="rp-cutoff">
                  <span className="rp-cutoff-where">{waypoint?.name ?? 'Point inconnu'}</span>
                  <span className="rp-cutoff-when">
                    {new Intl.DateTimeFormat('fr-FR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                      timeZone: timezone,
                    }).format(new Date(cutoff.cutoffDatetime))}
                  </span>
                  <span className="rp-cutoff-type">{CUTOFF_LABELS[cutoff.cutoffType]}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Divider spaced />

      <section>
        <MicroLabel>Informations officielles</MicroLabel>

        {grouped.length === 0 ? (
          <EmptyState
            title="Aucune information publiée."
            detail="Les documents de cette épreuve n’ont pas encore été analysés, ou leurs informations attendent la validation de l’organisation."
          >
            <p>
              Chaque information publiée ici portera son niveau de confiance et le document dont
              elle vient, page et article compris.
            </p>
          </EmptyState>
        ) : (
          grouped.map((group) => (
            <div key={group.category} className="rp-fact-group">
              <h3 className="pk-h2 rp-fact-group-title">{CATEGORY_LABELS[group.category]}</h3>

              <div className="rp-fact-list">
                {group.entries.map((fact) => (
                  <FactRow key={fact.factId} fact={fact} />
                ))}
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
