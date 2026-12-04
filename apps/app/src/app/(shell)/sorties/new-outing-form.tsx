'use client';

import type { OutingLinkOption } from '@pluka/domain';
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';

import {
  createOutingAction,
  previewOutingGpxAction,
  type OutingFormState,
  type OutingPreviewState,
} from '@/app/(shell)/sorties/actions';
import {
  OutingConditionsFields,
  OutingScheduleFields,
  type OutingConditions,
} from '@/app/(shell)/sorties/outing-fields';
import { Icon } from '@/components/icon';
import {
  conditionsLabel,
  durationInputSeconds,
  formatGain,
  formatKm,
  outingDay,
} from '@/lib/outing-format';
import { averagePace, paceFigures } from '@/lib/pace';
import { OUTING_PROFILE_HEIGHT, OUTING_PROFILE_WIDTH } from '@/lib/outing-profile';

const INITIAL: OutingFormState = {};
const NONE: ReadonlySet<string> = new Set();

/** Même plafond que le domaine (OUTING_GPX_MAX_BYTES) : refusé avant l'envoi. */
const GPX_MAX_BYTES = 10 * 1024 * 1024;

/** Le champ du formulaire qui porte chaque erreur du domaine, dans l'ordre de l'écran. */
const ERROR_FIELDS: readonly (readonly [string, string])[] = [
  ['gpx', '#so-gpx'],
  ['name', '#so-name'],
  ['plannedDate', '#so-new-date'],
  ['plannedDurationMinutes', 'input[name="hours"]'],
];

/** L'erreur qu'un champ efface quand on le modifie. */
function errorKey(field: string): string {
  if (field === 'hours' || field === 'minutes') return 'plannedDurationMinutes';
  if (field === 'startTime') return 'plannedDate';
  return field;
}

/** Ce que le coureur a saisi, relu pour le récapitulatif. */
interface Draft {
  readonly day: string;
  readonly start: string;
  readonly hours: string;
  readonly minutes: string;
}

const EMPTY_DRAFT: Draft = { day: '', start: '', hours: '', minutes: '' };
const NORMAL: OutingConditions = { hot: false, cold: false, night: false };

function field(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

/** « 3 h 15 » tel que saisi : le serveur valide, l'écran ne fait que relire. */
function durationText(draft: Draft): string | null {
  if (draft.hours === '' && draft.minutes === '') return null;
  const minutes = draft.minutes === '' ? '0' : draft.minutes;
  if (draft.hours === '' || draft.hours === '0') return `${minutes} min`;
  return `${draft.hours} h ${minutes.padStart(2, '0')}`;
}

function whenText(draft: Draft): string | null {
  if (draft.day === '') return null;
  const day = outingDay(draft.day);
  return draft.start === '' ? day : `${day} · ${draft.start}`;
}

/** « 10:36 /km · 5,7 km/h » — l'allure et la vitesse que la durée visée demande. */
function paceText(
  trace: { readonly distanceKm: number; readonly elevationGainM: number } | undefined,
  draft: Draft,
): string | null {
  if (trace === undefined) return null;
  const pace = averagePace(
    trace.distanceKm,
    trace.elevationGainM,
    durationInputSeconds(draft.hours, draft.minutes),
  );
  if (pace === null) return null;
  return paceFigures(pace)
    .slice(0, 2)
    .map((figure) => `${figure.value} ${figure.unit}`)
    .join(' · ');
}

function remainingText(quota: NonNullable<OutingLinkOption['quota']>): string {
  const left = quota.remaining;
  return `Il te reste ${String(left)} sortie${left > 1 ? 's' : ''} incluse${left > 1 ? 's' : ''} sur ${String(quota.max)}.`;
}

/** Ce que la création coûte, dit avant de la confirmer — 04_ENTITLEMENTS §27 à §32. */
function costText(option: OutingLinkOption): string | null {
  const quota = option.quota;
  if (quota === null) return null;
  const after = quota.remaining - 1;
  const rest = after === 0 ? 'ce sera la dernière' : `il t’en restera ${String(after)} ensuite`;
  return `Elle compte parmi les ${String(quota.max)} sorties incluses avec ta course : ${rest}. Une sortie supprimée ne rend pas sa place.`;
}

export interface NewOutingFormProps {
  /** Porté par le formulaire : un double envoi retrouve la même sortie (0120). */
  readonly outingId: string;
  readonly canCreatePersonal: boolean;
  /** Les courses auxquelles la sortie peut être liée, quota non épuisé. */
  readonly linkOptions: readonly OutingLinkOption[];
  /** « Tester ma stratégie » (00 §19.5) : la course déjà choisie. */
  readonly initialLink?: string;
  /** Et le nom proposé, que la trace ne remplace pas. */
  readonly initialName?: string;
}

/**
 * « Préparer une sortie » — 00_PRODUCT_SPEC §19.1 ; prototype, `sortieNew`.
 *
 * Des cartes, dans l'ordre où on les remplit : la trace — lue dès qu'elle est
 * choisie ou déposée, elle montre profil, distance et dénivelé, et nomme la
 * sortie —, le moment et la durée, les conditions, et la course quand il y a un
 * choix à faire. À côté, le récapitulatif relit la saisie et dit, avant de
 * confirmer, à quelle course la sortie est rattachée et ce qu'elle coûte. Un
 * refus garde tout ce qui a été saisi, fichier compris, et mène au premier
 * champ à corriger.
 */
export function NewOutingForm({
  outingId,
  canCreatePersonal,
  linkOptions,
  initialLink,
  initialName = '',
}: NewOutingFormProps) {
  const [state, create, creating] = useActionState(createOutingAction, INITIAL);
  const [preview, setPreview] = useState<OutingPreviewState>({});
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, startReading] = useTransition();
  const [, startSubmit] = useTransition();
  const [name, setName] = useState(initialName);
  const [link, setLink] = useState(
    linkOptions.find((option) => option.participantRaceId === initialLink)?.participantRaceId ??
      linkOptions[0]?.participantRaceId ??
      'personal',
  );
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [conditions, setConditions] = useState<OutingConditions>(NORMAL);
  // Les champs corrigés depuis la dernière réponse : leur erreur s'efface.
  const [edits, setEdits] = useState<{
    readonly answer: OutingFormState;
    readonly keys: ReadonlySet<string>;
  }>({ answer: INITIAL, keys: NONE });
  const form = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Une réponse du serveur remet ses erreurs à l'écran et mène à la première.
  useEffect(() => {
    const errors = state.fieldErrors ?? {};
    const first = ERROR_FIELDS.find(([key]) => errors[key] !== undefined);
    if (first === undefined) return;
    const field = form.current?.querySelector<HTMLElement>(first[1]);
    field?.focus();
    field?.scrollIntoView({ block: 'center' });
  }, [state]);

  const edited = edits.answer === state ? edits.keys : NONE;
  const fieldErrors = Object.fromEntries(
    Object.entries(state.fieldErrors ?? {}).filter(([key]) => !edited.has(key)),
  );
  // « Vérifie les champs signalés » s'en va avec la dernière erreur corrigée.
  const summaryOnly = state.fieldErrors !== undefined;
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  const gpxError = preview.error ?? fieldErrors.gpx;
  const trace = reading ? undefined : preview.preview;
  const chosen = linkOptions.find((option) => option.participantRaceId === link);

  function markEdited(key: string) {
    setEdits((current) => {
      const keys = current.answer === state ? current.keys : NONE;
      return keys.has(key) ? current : { answer: state, keys: new Set(keys).add(key) };
    });
  }

  function readTrace(file: File | undefined) {
    markEdited('gpx');
    if (file === undefined) {
      setPreview({});
      setFileName(null);
      return;
    }
    setFileName(file.name);
    if (file.size > GPX_MAX_BYTES) {
      setPreview({ error: 'Ce fichier dépasse 10 Mo. Exporte une trace plus légère.' });
      return;
    }
    const data = new FormData();
    data.set('gpx', file);
    startReading(async () => {
      const result = await previewOutingGpxAction(data);
      setPreview(result);
      const trackName = result.preview?.trackName ?? null;
      if (trackName !== null) setName((current) => (current === '' ? trackName : current));
    });
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const input = fileInput.current;
    const files = event.dataTransfer.files;
    if (input === null || files.length === 0) return;
    input.files = files;
    readTrace(files[0]);
  }

  function onEdit(event: ChangeEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    setDraft({
      day: field(data, 'plannedDate'),
      start: field(data, 'startTime'),
      hours: field(data, 'hours'),
      minutes: field(data, 'minutes'),
    });
    const changed = (event.target as { name?: unknown }).name;
    if (typeof changed !== 'string' || changed === '') return;
    markEdited(errorKey(changed));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startSubmit(() => create(data));
  }

  const showDrop = trace === undefined && !reading;
  // Un seul choix possible : pas de question, le rattachement est dit dans le récapitulatif.
  const asksLink = linkOptions.length > 1 || (linkOptions.length > 0 && canCreatePersonal);
  const fixedLink = !asksLink && linkOptions.length === 1 ? chosen : undefined;
  const duration = durationText(draft);
  const pace = paceText(trace, draft);
  const when = whenText(draft);
  const cost = chosen === undefined ? null : costText(chosen);

  return (
    <form ref={form} className="so-new" onSubmit={onSubmit} onChange={onEdit} noValidate>
      <input type="hidden" name="outingId" value={outingId} />
      {linkOptions.length === 0 ? <input type="hidden" name="link" value="personal" /> : null}
      {fixedLink === undefined ? null : (
        <input type="hidden" name="link" value={fixedLink.participantRaceId} />
      )}

      <div className="so-new-main">
        <section className="so-card so-part" aria-labelledby="so-step-trace">
          <header className="so-part-head">
            <span className="so-part-num" aria-hidden="true">
              1
            </span>
            <div className="so-part-heading">
              <h2 id="so-step-trace" className="so-card-title">
                Ta trace
              </h2>
              <p id="so-gpx-hint" className="so-card-sub">
                Exportée de ta montre, de Strava ou d’un site de cartographie. PLUKA en tire le
                profil, la distance et le dénivelé&nbsp;; le fichier n’est pas conservé.
              </p>
            </div>
          </header>

          <div className="so-field">
            <span className="pk-visually-hidden" id="so-gpx-label">
              Trace GPX
            </span>
            {/* Le champ reste dans le formulaire sous la carte de la trace : c'est lui qu'on envoie. */}
            <input
              ref={fileInput}
              id="so-gpx"
              name="gpx"
              type="file"
              accept=".gpx,application/gpx+xml"
              className="so-file-input"
              tabIndex={showDrop ? 0 : -1}
              aria-labelledby="so-gpx-label so-drop-title"
              aria-describedby={gpxError === undefined ? 'so-gpx-hint' : 'so-gpx-error so-gpx-hint'}
              aria-invalid={gpxError === undefined ? undefined : true}
              onChange={(event) => readTrace(event.currentTarget.files?.[0])}
            />

            {showDrop ? (
              <label
                htmlFor="so-gpx"
                className="so-drop"
                data-dragging={dragging ? 'true' : undefined}
                data-invalid={gpxError === undefined ? undefined : 'true'}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
              >
                <span className="so-drop-icon">
                  <Icon name="UploadSimple" size={24} />
                </span>
                <span id="so-drop-title" className="so-drop-title">
                  {fileName === null ? 'Importer un fichier GPX' : 'Choisir un autre fichier'}
                </span>
                <span className="so-drop-sub">
                  <span className="so-drop-pointer">ou dépose-le ici · </span>10 Mo au plus
                </span>
              </label>
            ) : null}

            {reading ? (
              <div className="so-trace so-trace-reading" role="status">
                <span className="so-spin">
                  <Icon name="CircleNotch" />
                </span>
                Analyse de la trace…
              </div>
            ) : null}

            {trace === undefined ? null : (
              <div className="so-trace">
                <div className="so-trace-head">
                  <span className="so-trace-ok">
                    <Icon name="CheckCircle" />
                  </span>
                  <span className="so-trace-file">{fileName}</span>
                  <button
                    type="button"
                    className="pk-btn pk-button-ghost so-trace-change"
                    onClick={() => fileInput.current?.click()}
                  >
                    Changer
                  </button>
                </div>
                <svg
                  viewBox={`0 0 ${String(OUTING_PROFILE_WIDTH)} ${String(OUTING_PROFILE_HEIGHT)}`}
                  preserveAspectRatio="none"
                  className="so-trace-svg"
                  aria-hidden="true"
                >
                  <path d={trace.area} fill="var(--pk-glacier-bg)" />
                  <path
                    d={trace.line}
                    fill="none"
                    stroke="var(--pk-forest)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <dl className="so-trace-facts">
                  <div>
                    <dt>Distance</dt>
                    <dd>{formatKm(trace.distanceKm)}</dd>
                  </div>
                  <div>
                    <dt>D+</dt>
                    <dd>{formatGain(trace.elevationGainM)}</dd>
                  </div>
                  <div>
                    <dt>D−</dt>
                    <dd>{formatGain(trace.elevationLossM)}</dd>
                  </div>
                </dl>
              </div>
            )}

            {gpxError === undefined ? null : (
              <p id="so-gpx-error" className="pk-field-error" role="alert">
                {gpxError}
              </p>
            )}
          </div>

          <div className="so-field">
            <label htmlFor="so-name" className="pk-label">
              Nom de la sortie
            </label>
            <input
              id="so-name"
              name="name"
              className="lb-input"
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              placeholder="Sortie longue au Pilat"
              maxLength={120}
              required
              aria-invalid={fieldErrors.name === undefined ? undefined : true}
              aria-describedby={fieldErrors.name === undefined ? undefined : 'so-name-error'}
            />
            {fieldErrors.name === undefined ? null : (
              <p id="so-name-error" className="pk-field-error">
                {fieldErrors.name}
              </p>
            )}
          </div>
        </section>

        <section className="so-card so-part" aria-labelledby="so-step-when">
          <header className="so-part-head">
            <span className="so-part-num" aria-hidden="true">
              2
            </span>
            <div className="so-part-heading">
              <h2 id="so-step-when" className="so-card-title">
                Quand, et combien de temps
              </h2>
              <p className="so-card-sub">
                Le jour et l’heure peuvent attendre&nbsp;; la durée visée, non.
              </p>
            </div>
          </header>
          <OutingScheduleFields
            fieldErrors={fieldErrors}
            idPrefix="so-new"
            pacing={{
              distanceKm: trace?.distanceKm ?? null,
              elevationGainM: trace?.elevationGainM ?? null,
            }}
          />
        </section>

        <section className="so-card so-part" aria-labelledby="so-step-conditions">
          <header className="so-part-head">
            <span className="so-part-num" aria-hidden="true">
              3
            </span>
            <div className="so-part-heading">
              <h2 id="so-step-conditions" className="so-card-title">
                Conditions prévues
              </h2>
              <p className="so-card-sub">Celles que tu attends&nbsp;: PLUKA ne les devine pas.</p>
            </div>
          </header>
          <OutingConditionsFields hideLegend onConditionsChange={setConditions} />
        </section>

        {asksLink ? (
          <section className="so-card so-part" aria-labelledby="so-step-link">
            <header className="so-part-head">
              <span className="so-part-num" aria-hidden="true">
                4
              </span>
              <div className="so-part-heading">
                <h2 id="so-step-link" className="so-card-title">
                  Course préparée
                </h2>
                <p className="so-card-sub">
                  Une sortie liée prépare ta course&nbsp;; une sortie libre reste à part.
                </p>
              </div>
            </header>
            <fieldset className="so-fieldset">
              <legend className="pk-visually-hidden">Course préparée</legend>
              <div className="so-choices">
                {linkOptions.map((option) => (
                  <label key={option.participantRaceId} className="so-choice">
                    <input
                      type="radio"
                      name="link"
                      value={option.participantRaceId}
                      checked={link === option.participantRaceId}
                      onChange={() => setLink(option.participantRaceId)}
                    />
                    <span className="so-choice-text">
                      <span className="so-choice-title">{option.raceName}</span>
                      <span className="so-choice-sub">
                        {option.quota === null
                          ? 'Rattachée à ta préparation de cette course.'
                          : remainingText(option.quota)}
                      </span>
                    </span>
                  </label>
                ))}
                {canCreatePersonal ? (
                  <label className="so-choice">
                    <input
                      type="radio"
                      name="link"
                      value="personal"
                      checked={link === 'personal'}
                      onChange={() => setLink('personal')}
                    />
                    <span className="so-choice-text">
                      <span className="so-choice-title">Sortie libre</span>
                      <span className="so-choice-sub">Sans course associée.</span>
                    </span>
                  </label>
                ) : null}
              </div>
            </fieldset>
          </section>
        ) : null}
      </div>

      <aside className="so-new-aside" aria-labelledby="so-recap-title">
        <section className="so-card so-recap">
          <p className="pk-label">Récapitulatif</p>
          <h2 id="so-recap-title" className="so-recap-title">
            {name.trim() === '' ? 'Ta sortie' : name}
          </h2>
          <dl className="so-recap-list">
            <div>
              <dt>Trace</dt>
              <dd data-empty={trace === undefined ? 'true' : undefined}>
                {trace === undefined
                  ? 'À importer'
                  : `${formatKm(trace.distanceKm)} · ${formatGain(trace.elevationGainM)} D+`}
              </dd>
            </div>
            <div>
              <dt>Durée visée</dt>
              <dd data-empty={duration === null ? 'true' : undefined}>
                {duration ?? 'À indiquer'}
              </dd>
            </div>
            {pace === null ? null : (
              <div>
                <dt>Allure</dt>
                <dd>{pace}</dd>
              </div>
            )}
            <div>
              <dt>Quand</dt>
              <dd data-empty={when === null ? 'true' : undefined}>{when ?? 'Jour à définir'}</dd>
            </div>
            <div>
              <dt>Conditions</dt>
              <dd>{conditionsLabel(conditions)}</dd>
            </div>
            <div>
              <dt>Course</dt>
              <dd>{chosen === undefined ? 'Sortie libre' : chosen.raceName}</dd>
            </div>
          </dl>

          {cost === null ? null : (
            <p className="so-recap-cost">
              <Icon name="LinkSimple" size={16} />
              <span>{cost}</span>
            </p>
          )}

          {state.error === undefined || (summaryOnly && !hasFieldErrors) ? null : (
            <p className="pk-field-error so-form-error" role="alert">
              {state.error}
            </p>
          )}

          <button
            type="submit"
            className="pk-btn pk-button-primary so-submit so-submit-wide"
            disabled={creating || reading}
          >
            {creating ? 'Préparation de ta sortie…' : 'Préparer cette sortie'}
            {creating ? null : <Icon name="ArrowRight" />}
          </button>
        </section>
      </aside>
    </form>
  );
}
