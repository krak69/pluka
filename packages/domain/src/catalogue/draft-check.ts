import type { ProposedRaceView, ProvenValue, RaceProposalView } from './race-catalogue.js';

/**
 * Niveau de vérification d'une fiche à valider — SOURCES_EXTRACTION §11.2,
 * décision du 2026-12-22.
 *
 * Pas un pourcentage, pas la confiance que l'IA s'attribue (AGENTS §49, §28) :
 * des règles déterministes, et chaque niveau garde ses raisons pour les
 * afficher. Pur : aucune horloge, aucun réseau.
 */
export const DRAFT_CHECK_VERSION = 'draft-check-1.0.0';

export type CheckLevel =
  /** Phrase exacte sur le site, aucun signal. */
  | 'confirmed'
  /** Phrase exacte, mais au moins un signal. */
  | 'check'
  /** Absente du site, déduite d'une autre valeur. */
  | 'deduced'
  /** Obligatoire et introuvable. */
  | 'missing'
  /** Facultative et introuvable : rien à faire. */
  | 'absent';

export type CheckNote =
  // Signaux de la lecture (packages/sources, race-proposal-1.3.0).
  | 'past_edition_page'
  | 'race_not_named'
  // Signaux calculés ici.
  | 'shared_quote'
  | 'year_not_written'
  | 'outside_edition'
  | 'unusual_month'
  | 'steep_ratio'
  | 'country_several_zones'
  // Signaux d'un candidat de la revue (§28).
  | 'conflicts_published'
  | 'flagged_for_review'
  | 'model_unsure'
  | 'no_excerpt'
  // Raisons d'une origine, d'une déduction ou d'un manque.
  | 'read_by_rule'
  | 'read_by_model'
  | 'from_edition_date'
  | 'from_race_dates'
  | 'from_country'
  | 'not_found';

const READING_NOTES = new Set<CheckNote>(['past_edition_page', 'race_not_named']);

/** Les raisons qui disent seulement d'où vient une valeur, sans rien signaler. */
const ORIGIN_NOTES = new Set<CheckNote>([
  'read_by_rule',
  'read_by_model',
  'from_edition_date',
  'from_race_dates',
  'from_country',
  'not_found',
]);

export interface CheckedField<T> {
  readonly value: T | null;
  readonly level: CheckLevel;
  readonly notes: readonly CheckNote[];
  /** La phrase du site, quand la valeur en vient. */
  readonly proof: ProvenValue<T> | null;
}

export interface CheckedRace {
  readonly name: CheckedField<string>;
  readonly distanceKm: CheckedField<number>;
  readonly elevationGainM: CheckedField<number>;
  readonly startDate: CheckedField<string>;
  readonly startTime: CheckedField<string>;
  readonly timezone: CheckedField<string>;
}

export type CheckCounts = Readonly<Record<Exclude<CheckLevel, 'absent'>, number>>;

export interface DraftCheck {
  readonly version: string;
  readonly edition: {
    readonly startDate: CheckedField<string>;
    readonly endDate: CheckedField<string>;
  };
  readonly races: readonly CheckedRace[];
  readonly counts: CheckCounts;
  /**
   * Tout ce qui est obligatoire est confirmé ou déduit, sans signal : le
   * brouillon peut se créer sans tout relire.
   */
  readonly ready: boolean;
}

/** Plus de D+ par kilomètre que ça : un kilomètre vertical, ou une erreur de lecture. */
export const STEEP_METERS_PER_KM = 200;

/**
 * Fuseau d'un pays du catalogue. Un pays à un seul fuseau le donne ; un pays
 * dont un fuseau domine le donne « à vérifier » ; un pays sans fuseau dominant
 * (États-Unis, Canada, Australie, Brésil, Mexique, Indonésie…) n'en donne pas.
 */
const SINGLE_ZONE: Readonly<Record<string, string>> = {
  AD: 'Europe/Andorra',
  AR: 'America/Argentina/Buenos_Aires',
  AT: 'Europe/Vienna',
  BE: 'Europe/Brussels',
  BG: 'Europe/Sofia',
  CH: 'Europe/Zurich',
  CN: 'Asia/Shanghai',
  CZ: 'Europe/Prague',
  DE: 'Europe/Berlin',
  DK: 'Europe/Copenhagen',
  FI: 'Europe/Helsinki',
  FR: 'Europe/Paris',
  GB: 'Europe/London',
  GF: 'America/Cayenne',
  GP: 'America/Guadeloupe',
  GR: 'Europe/Athens',
  HK: 'Asia/Hong_Kong',
  HR: 'Europe/Zagreb',
  HU: 'Europe/Budapest',
  IE: 'Europe/Dublin',
  IS: 'Atlantic/Reykjavik',
  IT: 'Europe/Rome',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  LU: 'Europe/Luxembourg',
  LV: 'Europe/Riga',
  MA: 'Africa/Casablanca',
  MC: 'Europe/Monaco',
  MQ: 'America/Martinique',
  MY: 'Asia/Kuala_Lumpur',
  NC: 'Pacific/Noumea',
  NL: 'Europe/Amsterdam',
  NO: 'Europe/Oslo',
  NP: 'Asia/Kathmandu',
  OM: 'Asia/Muscat',
  PL: 'Europe/Warsaw',
  RE: 'Indian/Reunion',
  RO: 'Europe/Bucharest',
  SE: 'Europe/Stockholm',
  SI: 'Europe/Ljubljana',
  SK: 'Europe/Bratislava',
  TH: 'Asia/Bangkok',
  TR: 'Europe/Istanbul',
  TW: 'Asia/Taipei',
  VN: 'Asia/Ho_Chi_Minh',
  YT: 'Indian/Mayotte',
  ZA: 'Africa/Johannesburg',
};

const MAIN_ZONE: Readonly<Record<string, string>> = {
  CL: 'America/Santiago',
  EC: 'America/Guayaquil',
  ES: 'Europe/Madrid',
  NZ: 'Pacific/Auckland',
  PT: 'Europe/Lisbon',
};

function field<T>(
  value: T | null,
  level: CheckLevel,
  notes: readonly CheckNote[],
  proof: ProvenValue<T> | null = null,
): CheckedField<T> {
  return { value, level, notes, proof };
}

/** Une valeur prouvée : confirmée sans signal, à vérifier sinon. */
function proved<T>(proof: ProvenValue<T>, extra: readonly CheckNote[]): CheckedField<T> {
  const stored = (proof.notes ?? []).filter((note): note is CheckNote =>
    READING_NOTES.has(note as CheckNote),
  );
  const notes = [...new Set([...stored, ...extra])];
  return field(proof.value, notes.length === 0 ? 'confirmed' : 'check', notes, proof);
}

/** Une valeur déduite : déduite, ou à vérifier si un signal s'y ajoute. */
function deduced<T>(value: T, notes: readonly CheckNote[]): CheckedField<T> {
  const warned = notes.some((note) => !ORIGIN_NOTES.has(note));
  return field(value, warned ? 'check' : 'deduced', notes);
}

function yearWritten(day: string, quote: string): boolean {
  return quote.includes(day.slice(0, 4));
}

function monthsApart(a: number, b: number): number {
  const gap = Math.abs(a - b) % 12;
  return Math.min(gap, 12 - gap);
}

/** Le fuseau du pays du catalogue, quand il se déduit. */
export function timezoneOfCountry(countryCode: string | null): CheckedField<string> {
  const code = countryCode?.toUpperCase() ?? '';
  const single = SINGLE_ZONE[code];
  if (single !== undefined) return deduced(single, ['from_country']);
  const main = MAIN_ZONE[code];
  if (main !== undefined) return deduced(main, ['from_country', 'country_several_zones']);
  return field<string>(null, 'missing', ['not_found']);
}

type ProofKey = 'distanceKm' | 'elevationGainM' | 'startTime';

/** Une même phrase pour le même champ de plusieurs épreuves : laquelle est la bonne ? */
function sharedQuotes(races: readonly ProposedRaceView[], key: ProofKey): ReadonlySet<string> {
  const seen = new Map<string, number>();
  for (const race of races) {
    const proof = race[key];
    if (proof === null) continue;
    const id = `${proof.url}\n${proof.quote}`;
    seen.set(id, (seen.get(id) ?? 0) + 1);
  }
  return new Set([...seen].filter(([, count]) => count > 1).map(([id]) => id));
}

export interface RaceCheckContext {
  /** Toutes les épreuves de la proposition : une phrase partagée se voit entre elles. */
  readonly races: readonly ProposedRaceView[];
  /** Premier et dernier jour de l'édition, prouvés, déduits ou saisis. */
  readonly editionStart: string | null;
  readonly editionEnd: string | null;
  readonly timezone: CheckedField<string>;
}

/** Une épreuve proposée, champ par champ. */
export function checkProposedRace(race: ProposedRaceView, context: RaceCheckContext): CheckedRace {
  const shared = {
    distanceKm: sharedQuotes(context.races, 'distanceKm'),
    elevationGainM: sharedQuotes(context.races, 'elevationGainM'),
    startTime: sharedQuotes(context.races, 'startTime'),
  };
  const sharing = (key: ProofKey): CheckNote[] => {
    const proof = race[key];
    return proof !== null && shared[key].has(`${proof.url}\n${proof.quote}`)
      ? ['shared_quote']
      : [];
  };

  const steep =
    race.distanceKm !== null &&
    race.elevationGainM !== null &&
    race.elevationGainM.value / race.distanceKm.value > STEEP_METERS_PER_KM;
  const steepNote: CheckNote[] = steep ? ['steep_ratio'] : [];

  const distanceKm =
    race.distanceKm === null
      ? field<number>(null, 'missing', ['not_found'])
      : proved(race.distanceKm, [...sharing('distanceKm'), ...steepNote]);
  const elevationGainM =
    race.elevationGainM === null
      ? field<number>(null, 'absent', ['not_found'])
      : proved(race.elevationGainM, [...sharing('elevationGainM'), ...steepNote]);

  const last = context.editionEnd ?? context.editionStart;
  let startDate: CheckedField<string>;
  if (race.startDate !== null) {
    const day = race.startDate.value;
    const notes: CheckNote[] = [];
    if (!yearWritten(day, race.startDate.quote)) notes.push('year_not_written');
    if (
      context.editionStart !== null &&
      last !== null &&
      (day < context.editionStart || day > last)
    ) {
      notes.push('outside_edition');
    }
    startDate = proved(race.startDate, notes);
  } else if (context.editionStart !== null) {
    startDate = deduced(context.editionStart, ['from_edition_date']);
  } else {
    startDate = field<string>(null, 'missing', ['not_found']);
  }

  return {
    name: proved(race.name, []),
    distanceKm,
    elevationGainM,
    startDate,
    startTime:
      race.startTime === null
        ? field<string>(null, 'missing', ['not_found'])
        : proved(race.startTime, sharing('startTime')),
    timezone: context.timezone,
  };
}

const EMPTY_COUNTS: CheckCounts = { confirmed: 0, check: 0, deduced: 0, missing: 0 };

function count(counts: CheckCounts, fields: readonly CheckedField<unknown>[]): CheckCounts {
  const next = { ...counts };
  for (const checked of fields) {
    if (checked.level !== 'absent') next[checked.level] += 1;
  }
  return next;
}

/**
 * La fiche à valider d'une course : l'édition et ses épreuves, chaque valeur
 * avec son niveau. Sans proposition, tout ce qui est obligatoire est à
 * compléter.
 */
export function checkRaceDraft(input: {
  readonly proposal: RaceProposalView | null;
  /** Mois habituel du catalogue, 1 à 12. */
  readonly usualMonth: number | null;
  readonly countryCode: string | null;
}): DraftCheck {
  const proposal = input.proposal;
  const races = proposal?.races ?? [];
  const raceDays = races
    .map((race) => race.startDate?.value ?? null)
    .filter((day): day is string => day !== null)
    .sort();
  const firstRaceDay = raceDays[0] ?? null;
  const lastRaceDay = raceDays[raceDays.length - 1] ?? null;

  const monthNote = (day: string): CheckNote[] =>
    input.usualMonth !== null && monthsApart(Number(day.slice(5, 7)), input.usualMonth) > 1
      ? ['unusual_month']
      : [];

  let startDate: CheckedField<string>;
  const provenStart = proposal?.edition.startDate ?? null;
  if (provenStart !== null) {
    startDate = proved(provenStart, [
      ...(yearWritten(provenStart.value, provenStart.quote) ? [] : ['year_not_written' as const]),
      ...monthNote(provenStart.value),
    ]);
  } else if (firstRaceDay !== null) {
    startDate = deduced(firstRaceDay, ['from_race_dates', ...monthNote(firstRaceDay)]);
  } else {
    startDate = field<string>(null, 'missing', ['not_found']);
  }

  let endDate: CheckedField<string>;
  const provenEnd = proposal?.edition.endDate ?? null;
  if (provenEnd !== null) {
    endDate = proved(
      provenEnd,
      yearWritten(provenEnd.value, provenEnd.quote) ? [] : ['year_not_written'],
    );
  } else if (lastRaceDay !== null && startDate.value !== null && lastRaceDay > startDate.value) {
    endDate = deduced(lastRaceDay, ['from_race_dates']);
  } else {
    endDate = field<string>(null, 'absent', []);
  }

  const timezone = timezoneOfCountry(input.countryCode);
  const checkedRaces = races.map((race) =>
    checkProposedRace(race, {
      races,
      editionStart: startDate.value,
      editionEnd: endDate.value,
      timezone,
    }),
  );

  const counts = checkedRaces.reduce(
    (total, race) => count(total, Object.values(race)),
    count(EMPTY_COUNTS, [startDate, endDate]),
  );

  return {
    version: DRAFT_CHECK_VERSION,
    edition: { startDate, endDate },
    races: checkedRaces,
    counts,
    ready: checkedRaces.length > 0 && counts.missing === 0 && counts.check === 0,
  };
}

// ============================================================
// Candidats de la revue — SOURCES_EXTRACTION §28 (2026-12-22)
// ============================================================

export interface CandidateCheck {
  readonly level: 'confirmed' | 'check';
  readonly notes: readonly CheckNote[];
}

/**
 * Le niveau d'un candidat extrait d'une source. La confiance du modèle peut
 * le faire passer « à vérifier », jamais le confirmer : un candidat confirmé
 * a son extrait, ne contredit rien et n'est pas signalé.
 */
export function checkFactCandidate(candidate: {
  readonly status: string;
  readonly conflictStatus?: string | null;
  readonly origin?: string | null;
  readonly confidenceLabel: string | null;
  /** `undefined` quand l'écran ne connaît pas l'extrait. */
  readonly hasExcerpt?: boolean;
}): CandidateCheck {
  const notes: CheckNote[] = [];
  if (candidate.status === 'conflict' || (candidate.conflictStatus ?? null) !== null) {
    notes.push('conflicts_published');
  }
  if (candidate.status === 'needs_review') notes.push('flagged_for_review');
  if (candidate.confidenceLabel === 'medium' || candidate.confidenceLabel === 'low') {
    notes.push('model_unsure');
  }
  if (candidate.hasExcerpt === false) notes.push('no_excerpt');
  const warned = notes.length > 0;
  if (candidate.origin === 'deterministic') notes.push('read_by_rule');
  if (candidate.origin === 'ai') notes.push('read_by_model');
  return { level: warned ? 'check' : 'confirmed', notes };
}
