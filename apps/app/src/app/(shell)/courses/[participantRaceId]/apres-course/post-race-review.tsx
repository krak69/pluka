import type { PostRacePublicationRecord, PostRaceReviewRecord } from '@pluka/db';
import type { PostRaceView } from '@pluka/domain';
import { Input } from '@pluka/ui';
import Link from 'next/link';

import {
  savePostRaceAction,
  sendPlukaFeedbackAction,
} from '@/app/(shell)/courses/[participantRaceId]/apres-course/actions';
import { Icon } from '@/components/icon';
import { formatDuration } from '@/lib/plan-format';
import {
  ASSISTANCE_CHOICES,
  choiceLabel,
  choiceLabels,
  FEELING_CHOICES,
  formatChrono,
  gapLabel,
  HELPED_CHOICES,
  IMPROVE_CHOICES,
  NUTRITION_CHOICES,
  PLAN_CHOICES,
  PLUKA_HELP_CHOICES,
  postRaceError,
  RESULT_CHOICES,
  startDayLabel,
  type Choice,
} from '@/lib/post-race';

/**
 * Le bilan après-course — 00_PRODUCT_SPEC §23 ; prototype, `postForm`,
 * `postSaved` ; 04_ENTITLEMENTS §47 ; AC-POST-01, AC-POST-02 ; décisions du
 * 2026-12-04.
 *
 * Avant le jour du départ, il dit quand il s'ouvrira. Ensuite, le
 * questionnaire, puis le bilan relu. Le statut et le temps s'écrivent pour
 * tous ; le reste est le bilan complet (Race Pass, Pass Saison). Le bilan reste
 * privé ; relu, il propose d'en partager un retour choisi (0129).
 * « Qu'est-ce qui t'a le plus aidé ? » est posé à tous ; « Et PLUKA ? » suit
 * le bilan relu, dans sa propre carte (0130, décisions du 2026-12-05).
 *
 * `?modifier=1` rouvre le questionnaire ; `?enregistre=1` revient de l'envoi ;
 * `?pluka=modifier` rouvre « Et PLUKA ? », `?pluka=envoye` revient de l'envoi.
 */
export function PostRaceReview({
  view,
  editing,
  saved,
  error,
  share,
  pluka,
}: {
  readonly view: PostRaceView;
  readonly editing: boolean;
  readonly saved: boolean;
  readonly error: string | undefined;
  /** `?pluka=` : `modifier` rouvre la carte, `envoye` revient de l'envoi. */
  readonly pluka?: string | undefined;
  /** Son retour publié, nul sans retour ; absent quand la Communauté est coupée. */
  readonly share?: PostRacePublicationRecord | null | undefined;
}) {
  if (view.status === 'too_early') {
    return (
      <section className="so-card so-block pr-card" aria-labelledby="pr-soon-title">
        <h2 id="pr-soon-title" className="so-card-title">
          Ton bilan s’ouvrira le {startDayLabel(view.startDay)}
        </h2>
        <p className="so-card-sub">
          Le jour de la course, tu pourras noter comment elle s’est terminée, ton temps, et ce que
          tu retiens pour la prochaine.
        </p>
      </section>
    );
  }

  const review = view.review;
  if (review === null || editing) return <ReviewForm view={view} error={error} />;

  const rows: { readonly label: string; readonly value: string }[] = [
    {
      label: 'Résultat',
      value: [
        choiceLabel(RESULT_CHOICES, review.resultStatus),
        review.actualDurationSeconds === null ? null : formatChrono(review.actualDurationSeconds),
      ]
        .filter((part) => part !== null)
        .join(' · '),
    },
  ];
  if (view.targetDurationSeconds !== null) {
    rows.push({ label: 'Objectif', value: formatDuration(view.targetDurationSeconds) });
    if (review.actualDurationSeconds !== null && review.resultStatus === 'finisher') {
      rows.push({
        label: 'Écart',
        value: gapLabel(review.actualDurationSeconds, view.targetDurationSeconds),
      });
    }
  }
  const answers: readonly (readonly [string, string | null])[] = [
    ['Ressenti', choiceLabel(FEELING_CHOICES, review.overallFeeling)],
    ['Plan réaliste', choiceLabel(PLAN_CHOICES, review.planAccuracy)],
    ['Nutrition adaptée', choiceLabel(NUTRITION_CHOICES, review.nutritionFeedback)],
    ['Assistance', choiceLabel(ASSISTANCE_CHOICES, review.assistanceFeedback)],
    ['Matériel', review.equipmentFeedback],
    ['Je referais pareil', review.repeatSameText],
    ['Je changerais', review.changeText],
    ['Note privée', review.privateNote],
  ];
  for (const [label, value] of answers) if (value !== null) rows.push({ label, value });
  if (review.helpedMost.length > 0) {
    rows.push({
      label: 'Le plus utile',
      value: choiceLabels(HELPED_CHOICES, review.helpedMost).join(' · '),
    });
  }

  return (
    <>
      <section className="so-card so-block pr-card" aria-labelledby="pr-recap-title">
        {saved ? (
          <p className="fb-saved" role="status">
            <Icon name="CheckCircle" size={18} />
            Bilan enregistré
          </p>
        ) : null}
        <h2 id="pr-recap-title" className="so-card-title">
          Ton bilan
        </h2>
        <p className="so-card-sub">Il reste dans ton espace, avec ton Plan et ta préparation.</p>
        <dl className="pr-recap">
          {rows.map((row) => (
            <div key={row.label} className="pr-recap-row">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        {view.canEditAdvanced ? null : <Locked participantRaceId={view.participantRaceId} />}
        <Link
          href={`/courses/${view.participantRaceId}/apres-course?modifier=1#bilan`}
          className="fb-edit"
        >
          Modifier mon bilan
        </Link>
        {share === undefined ? null : (
          <ShareInvite participantRaceId={view.participantRaceId} share={share} />
        )}
      </section>
      <PlukaCard
        participantRaceId={view.participantRaceId}
        sent={review.plukaFeedback}
        mode={pluka}
        error={pluka === 'modifier' ? error : undefined}
      />
    </>
  );
}

/**
 * « Et PLUKA ? » — prototype, `postPluka` ; 0130. Envoyé à part, à l'équipe
 * PLUKA ; jamais publié, jamais lu par l'organisation. Renvoyable.
 */
function PlukaCard({
  participantRaceId,
  sent,
  mode,
  error,
}: {
  readonly participantRaceId: string;
  readonly sent: PostRaceReviewRecord['plukaFeedback'];
  readonly mode: string | undefined;
  readonly error: string | undefined;
}) {
  const self = `/courses/${participantRaceId}/apres-course`;
  const message = postRaceError(error);
  const editing = sent === null || mode === 'modifier';

  return (
    <section id="pluka" className="so-card so-block pr-card" aria-labelledby="pr-pluka-title">
      {mode === 'envoye' && sent !== null ? (
        <p className="fb-saved" role="status">
          <Icon name="CheckCircle" size={18} />
          Merci — ton retour est arrivé chez PLUKA.
        </p>
      ) : null}
      <h2 id="pr-pluka-title" className="so-card-title">
        Et PLUKA&nbsp;?
      </h2>
      {editing ? (
        <>
          <p className="so-card-sub">
            Ce retour va à l’équipe PLUKA, sans ton nom. Il n’est jamais publié dans la communauté
            ni lu par l’organisation.
          </p>
          {message === null ? null : (
            <p className="fb-error" role="alert">
              {message}
            </p>
          )}
          <form action={sendPlukaFeedbackAction} className="fb-form">
            <input type="hidden" name="participantRaceId" value={participantRaceId} />
            <Choices
              name="plukaHelp"
              legend="Est-ce que PLUKA t’a aidé à mieux préparer cette course ?"
              choices={PLUKA_HELP_CHOICES}
              value={sent?.help ?? null}
            />
            <Ticks
              name="plukaAreas"
              legend="Ce qu’on pourrait améliorer en priorité"
              hint="Facultatif · plusieurs choix possibles."
              choices={IMPROVE_CHOICES}
              values={sent?.areas ?? []}
            />
            <Note
              name="plukaText"
              label="Un mot pour l’équipe (facultatif)"
              value={sent?.text ?? null}
              placeholder="Ce qui t’a manqué, ce qui t’a servi…"
              max={2000}
            />
            <div className="fb-actions">
              <button type="submit" className="pk-btn pk-button-secondary">
                Envoyer à l’équipe PLUKA
              </button>
              {sent === null ? null : (
                <Link href={`${self}#pluka`} className="pk-btn pk-button-ghost">
                  Annuler
                </Link>
              )}
            </div>
          </form>
        </>
      ) : (
        <>
          <dl className="pr-recap">
            {[
              ['PLUKA t’a aidé', choiceLabel(PLUKA_HELP_CHOICES, sent.help)],
              ['À améliorer', choiceLabels(IMPROVE_CHOICES, sent.areas).join(' · ') || null],
              ['Ton mot', sent.text],
            ]
              .filter((row): row is [string, string] => row[1] !== null)
              .map(([label, value]) => (
                <div key={label} className="pr-recap-row">
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
          <Link href={`${self}?pluka=modifier#pluka`} className="fb-edit">
            Modifier mon retour à PLUKA
          </Link>
        </>
      )}
    </section>
  );
}

/** Prototype, `postSaved` : transmettre un retour aux prochains participants. */
function ShareInvite({
  participantRaceId,
  share,
}: {
  readonly participantRaceId: string;
  readonly share: PostRacePublicationRecord | null;
}) {
  const href = `/courses/${participantRaceId}/apres-course/partager`;
  return (
    <div className="pr-share">
      {share === null ? (
        <>
          <p>
            Tu peux transmettre un retour aux prochains participants&nbsp;: tu choisis exactement ce
            qui sera visible.
          </p>
          <Link href={href} className="pk-btn pk-button-secondary">
            Partager un retour aux futurs participants
          </Link>
        </>
      ) : (
        <>
          <p>
            {share.status === 'hidden'
              ? 'Ton retour public a été masqué par la modération.'
              : `Ton retour « ${share.title} » est publié dans la communauté.`}
          </p>
          <Link href={href} className="pk-link">
            Gérer mon retour public
          </Link>
        </>
      )}
    </div>
  );
}

function Choices({
  name,
  legend,
  choices,
  value,
  required = false,
}: {
  readonly name: string;
  readonly legend: string;
  readonly choices: readonly Choice[];
  readonly value: string | null;
  readonly required?: boolean;
}) {
  return (
    <fieldset className="fb-question">
      <legend className="fb-legend">{legend}</legend>
      <div className="so-chips">
        {choices.map((choice) => (
          <label key={choice.value} className="so-chip">
            <input
              type="radio"
              name={name}
              value={choice.value}
              defaultChecked={value === choice.value}
              required={required}
            />
            {choice.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Une question à plusieurs choix, en cases à cocher. */
function Ticks({
  name,
  legend,
  hint,
  choices,
  values,
}: {
  readonly name: string;
  readonly legend: string;
  readonly hint: string;
  readonly choices: readonly Choice[];
  readonly values: readonly string[];
}) {
  return (
    <fieldset className="fb-question" aria-describedby={`${name}-hint`}>
      <legend className="fb-legend">{legend}</legend>
      <p id={`${name}-hint`} className="pr-hint">
        {hint}
      </p>
      <div className="so-chips">
        {choices.map((choice) => (
          <label key={choice.value} className="so-chip">
            <input
              type="checkbox"
              name={name}
              value={choice.value}
              defaultChecked={values.includes(choice.value)}
            />
            {choice.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Note({
  name,
  label,
  value,
  placeholder,
  max,
}: {
  readonly name: string;
  readonly label: string;
  readonly value: string | null;
  readonly placeholder: string;
  readonly max: number;
}) {
  return (
    <label className="fb-question">
      <span className="fb-legend">{label}</span>
      <textarea
        name={name}
        className="pk-input fb-notes"
        rows={2}
        maxLength={max}
        defaultValue={value ?? ''}
        placeholder={placeholder}
      />
    </label>
  );
}

function Locked({ participantRaceId }: { readonly participantRaceId: string }) {
  return (
    <div className="pr-locked">
      <p className="so-note">
        <Icon name="LockSimple" size={16} /> Ton ressenti, la justesse de ton Plan, ta Nutrition,
        ton Assistance, ton matériel et ta note privée : le bilan complet fait partie du Race Pass
        et du Pass Saison.
      </p>
      <Link
        href={`/offre?course=${encodeURIComponent(participantRaceId)}`}
        className="pk-btn pk-button-secondary"
      >
        Débloquer avec le Race Pass
      </Link>
    </div>
  );
}

function ReviewForm({
  view,
  error,
}: {
  readonly view: PostRaceView;
  readonly error: string | undefined;
}) {
  const review = view.review;
  const message = postRaceError(error);

  return (
    <section id="bilan" className="so-card so-block pr-card" aria-labelledby="pr-form-title">
      <h2 id="pr-form-title" className="so-card-title">
        {review === null ? 'Comment s’est terminée ta course ?' : 'Modifier mon bilan'}
      </h2>
      <p className="so-card-sub">
        Deux minutes pour clôturer {view.raceName} : ce que tu gardes pour toi, pour ta prochaine
        course.
      </p>
      {message === null ? null : (
        <p className="fb-error" role="alert">
          {message}
        </p>
      )}
      <form action={savePostRaceAction} className="fb-form">
        <input type="hidden" name="participantRaceId" value={view.participantRaceId} />
        <Choices
          name="resultStatus"
          legend="Résultat"
          choices={RESULT_CHOICES}
          value={review?.resultStatus ?? null}
          required
        />
        <div className="pr-chrono">
          <Input
            id="pr-chrono"
            name="chrono"
            label="Ton temps"
            hint="Arrêts compris, par exemple 12:41:08. PLUKA ne lit aucun résultat officiel."
            inputMode="numeric"
            autoComplete="off"
            pattern="\d{1,3}[:h ]\s*[0-5]\d(:[0-5]\d)?"
            placeholder="12:41:08"
            defaultValue={
              review?.actualDurationSeconds == null
                ? ''
                : formatChrono(review.actualDurationSeconds)
            }
          />
          {view.targetDurationSeconds === null ? null : (
            <p className="pr-target">
              Ton objectif était {formatDuration(view.targetDurationSeconds)}.
            </p>
          )}
        </div>

        <input type="hidden" name="helpedAsked" value="1" />
        <Ticks
          name="helpedMost"
          legend="Qu’est-ce qui t’a le plus aidé ?"
          hint="Facultatif · plusieurs choix possibles. PLUKA s’en sert, sans ton nom, pour savoir ce qui t’est utile."
          choices={HELPED_CHOICES}
          values={review?.helpedMost ?? []}
        />

        {view.canEditAdvanced ? (
          <>
            <input type="hidden" name="advanced" value="1" />
            <Choices
              name="overallFeeling"
              legend="Comment s’est passée ta course ?"
              choices={FEELING_CHOICES}
              value={review?.overallFeeling ?? null}
            />
            <Choices
              name="planAccuracy"
              legend="Ton Plan était-il réaliste ?"
              choices={PLAN_CHOICES}
              value={review?.planAccuracy ?? null}
            />
            {view.ask.nutrition ? (
              <Choices
                name="nutritionFeedback"
                legend="Ta stratégie Nutrition était-elle adaptée ?"
                choices={NUTRITION_CHOICES}
                value={review?.nutritionFeedback ?? null}
              />
            ) : null}
            {view.ask.assistance ? (
              <Choices
                name="assistanceFeedback"
                legend="Ton organisation d’assistance a-t-elle fonctionné ?"
                choices={ASSISTANCE_CHOICES}
                value={review?.assistanceFeedback ?? null}
              />
            ) : null}
            <Note
              name="equipmentFeedback"
              label="Et ton matériel ?"
              value={review?.equipmentFeedback ?? null}
              placeholder="Ce qui a servi, ce qui a manqué, ce qui était en trop…"
              max={2000}
            />
            <Note
              name="repeatSameText"
              label="Ce que je referais pareil"
              value={review?.repeatSameText ?? null}
              placeholder="Une stratégie, un équipement, une organisation qui a bien fonctionné…"
              max={2000}
            />
            <Note
              name="changeText"
              label="Ce que je changerais"
              value={review?.changeText ?? null}
              placeholder="Une erreur, un choix ou une partie de ta préparation que tu modifierais…"
              max={2000}
            />
            <Note
              name="privateNote"
              label="Note privée"
              value={review?.privateNote ?? null}
              placeholder="Rien de ce que tu écris ici n’est partagé."
              max={4000}
            />
          </>
        ) : (
          <Locked participantRaceId={view.participantRaceId} />
        )}

        <div className="fb-actions">
          <button type="submit" className="pk-btn pk-button-primary">
            Enregistrer mon bilan
          </button>
          {review === null ? null : (
            <Link
              href={`/courses/${view.participantRaceId}/apres-course`}
              className="pk-btn pk-button-ghost"
            >
              Annuler
            </Link>
          )}
        </div>
        <p className="pr-private">
          <Icon name="LockSimple" size={14} /> Ton bilan reste privé : ni l’organisation ni les
          autres coureurs ne le lisent.
        </p>
      </form>
    </section>
  );
}
