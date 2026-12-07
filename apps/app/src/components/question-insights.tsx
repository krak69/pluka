import type { QuestionInsightsView } from '@pluka/domain';
import Link from 'next/link';

import { QuestionAnswerForm } from '@/components/question-answer-form';
import { factCategoryLabel } from '@/lib/organizer-course';

/**
 * Ce que vos participants cherchent — 00_PRODUCT_SPEC §34 ; migration 0139 ;
 * prototype, `orgInsightsQ` (onglet Participants).
 *
 * Trois lectures d'agrégats déjà masqués sous 10 participants : les thèmes,
 * les informations publiées qui suscitent encore beaucoup de questions, et les
 * thèmes restés sans information publiée. Le ton de §34.3 : un constat sur
 * l'information, jamais un reproche.
 */

const DAY = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Paris',
});

/** Publier une réponse : un éditeur de l'organisation, sur la course de la ligne (0140). */
export interface AnswerScope {
  readonly organizationId: string;
  readonly selection: string;
  readonly raceId: string;
  /** Matériel : son formulaire, dans Épreuves. */
  readonly equipmentHref: string;
}

function participants(count: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(count)} participants`;
}

export function QuestionInsights({
  raceName,
  insights,
  informationHref,
  sourcesHref,
  answer,
}: {
  /** Nul quand l'édition n'a qu'une épreuve. */
  readonly raceName: string | null;
  readonly insights: QuestionInsightsView;
  readonly informationHref: string;
  readonly sourcesHref: string;
  /** Nul : rôle en lecture seule, rien à publier. */
  readonly answer: AnswerScope | null;
}) {
  const top = insights.themes[0]?.participantCount ?? 0;
  const empty =
    insights.themes.length === 0 &&
    insights.documented.length === 0 &&
    insights.missing.length === 0;

  return (
    <div className="qi-race">
      {raceName === null ? null : <h3 className="pk-label">{raceName}</h3>}

      {empty ? (
        <p className="pk-body">
          Pas encore assez de questions sur ces {insights.windowDays} derniers jours : un sujet
          n’apparaît qu’à partir de {insights.minimumGroup} participants.
        </p>
      ) : null}

      {insights.themes.length === 0 ? null : (
        <div className="qi-block">
          <span className="pk-label">Thèmes · {insights.windowDays} derniers jours</span>
          <ul className="qi-themes">
            {insights.themes.map((item) => (
              <li key={item.theme} className="qi-theme">
                <span className="qi-theme-name">{factCategoryLabel(item.theme)}</span>
                <span className="qi-bar" aria-hidden="true">
                  <span
                    className="qi-bar-fill"
                    style={{ width: `${String(Math.round((item.participantCount / top) * 100))}%` }}
                  />
                </span>
                <span className="pk-data">{participants(item.participantCount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {insights.missing.length === 0 ? null : (
        <div className="qi-block">
          <span className="pk-label">Sans information publiée</span>
          <ul className="qi-items">
            {insights.missing.map((item) => (
              <li key={item.theme} className="qi-item">
                <span className="qi-item-badge qi-item-badge--missing">Information manquante</span>
                <span className="qi-item-title">{factCategoryLabel(item.theme)}</span>
                <span className="pk-data">
                  {participants(item.participantCount)} n’ont pas trouvé de réponse publiée
                </span>
                {item.answerPublishedAt !== null ? (
                  <>
                    <p className="pk-body">
                      Une information sur ce thème est publiée depuis le{' '}
                      {DAY.format(new Date(item.answerPublishedAt))} : les prochaines questions
                      pourront s’appuyer dessus.
                    </p>
                    <Link href={informationHref} className="pk-btn pk-button-secondary qi-cta">
                      Voir l’information
                    </Link>
                  </>
                ) : answer === null ? (
                  <Link href={sourcesHref} className="pk-btn pk-button-secondary qi-cta">
                    Voir les documents de la course
                  </Link>
                ) : item.theme === 'equipment' ? (
                  <Link href={answer.equipmentHref} className="pk-btn pk-button-secondary qi-cta">
                    Ajouter au matériel
                  </Link>
                ) : (
                  <details className="st-details qi-answer-details">
                    <summary>Publier une réponse officielle</summary>
                    <QuestionAnswerForm
                      organizationId={answer.organizationId}
                      selection={answer.selection}
                      raceId={answer.raceId}
                      theme={item.theme}
                      themeLabel={factCategoryLabel(item.theme)}
                    />
                    <p className="pk-field-hint">
                      Ou ajoutez un document :{' '}
                      <Link href={sourcesHref} className="pk-link">
                        Sources
                      </Link>
                      .
                    </p>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {insights.documented.length === 0 ? null : (
        <div className="qi-block">
          <span className="pk-label">Informations publiées, beaucoup demandées</span>
          <ul className="qi-items">
            {insights.documented.map((item) => (
              <li key={item.factId} className="qi-item">
                <span className="qi-item-badge">Information beaucoup demandée</span>
                <span className="qi-item-title">
                  {factCategoryLabel(item.theme)}
                  {item.value === null ? '' : ` · ${item.value}`}
                </span>
                <span className="pk-data">
                  {participants(item.participantCount)} ont posé une question à ce sujet
                </span>
                <p className="pk-body">
                  Cette information continue de générer beaucoup de questions.
                </p>
                <Link href={informationHref} className="pk-btn pk-button-secondary qi-cta">
                  Voir l’information
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
