import type { SeasonRace, SeasonView, SeasonYear } from '@pluka/domain';
import Link from 'next/link';

import { keepStrategyAction } from '@/app/(shell)/bibliotheque/strategies/actions';
import { setPreparationReadyAction } from '@/app/(shell)/saison/actions';
import { Icon } from '@/components/icon';
import { memoryLine, raceMeta, startParts, STATE_LABELS } from '@/lib/season';

/**
 * Ma saison — 00_PRODUCT_SPEC §11 ; prototype, `isSaison`, `seasonRaces` ;
 * 04_ENTITLEMENTS §50 ; décisions du 2026-12-04.
 *
 * Une section par année, la plus récente en haut : ses chiffres, puis ses
 * courses par date. Chaque course dit où elle en est et où reprendre ; sous
 * une course passée, ce que le coureur en a retenu (Pass Saison). Pas de
 * calendrier d'entraînement.
 */
export function SeasonYears({ view, now }: { readonly view: SeasonView; readonly now: Date }) {
  if (view.years.length === 0) {
    return (
      <section className="so-card so-empty" aria-labelledby="ss-empty-title">
        <span className="so-empty-icon">
          <Icon name="CalendarDots" size={28} />
        </span>
        <h2 id="ss-empty-title" className="so-card-title">
          Ta saison commence par une course
        </h2>
        <p className="so-card-sub">
          Trouve ta course : PLUKA part des informations officielles et construit ton Plan.
        </p>
        <Link href="/recherche" className="pk-btn pk-button-secondary">
          Trouver ma course
        </Link>
      </section>
    );
  }

  return (
    <>
      {view.years.map((year) => (
        <Year key={year.year} year={year} now={now} />
      ))}
    </>
  );
}

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count > 1 ? many : one}`;
}

function Year({ year, now }: { readonly year: SeasonYear; readonly now: Date }) {
  const titleId = `ss-year-${String(year.year)}`;
  const stats = [
    plural(year.counts.total, 'course', 'courses'),
    plural(year.counts.closed, 'terminée', 'terminées'),
    `${String(year.counts.preparing)} en préparation`,
    `${String(year.counts.toPrepare)} à préparer`,
  ];
  return (
    <section className="ss-year" aria-labelledby={titleId}>
      <header className="ss-year-head">
        <h2 id={titleId} className="ss-year-title">
          {year.year}
        </h2>
        <p className="pk-data ss-year-stats">{stats.join(' · ')}</p>
      </header>
      <ul className="ss-races">
        {year.races.map((race) => (
          <li key={race.participantRaceId} id={`course-${race.participantRaceId}`}>
            <Race race={race} now={now} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Race({ race, now }: { readonly race: SeasonRace; readonly now: Date }) {
  const { day, month } = startParts(race);
  const base = `/courses/${race.participantRaceId}`;
  const open = race.state === 'to_prepare' || race.state === 'preparing' || race.state === 'ready';

  return (
    <article
      className={`so-card ss-race${race.state === 'preparing' || race.state === 'ready' ? ' ss-race-current' : ''}`}
      aria-labelledby={`ss-name-${race.participantRaceId}`}
    >
      <p className="ss-date" aria-hidden="true">
        <span className="pk-data ss-day">{day}</span>
        <span className="pk-label ss-month">{month}</span>
      </p>
      <div className="ss-body">
        <p className="ss-head">
          <span id={`ss-name-${race.participantRaceId}`} className="ss-name">
            {race.name}
          </span>
          <span className={`pk-data ss-state ss-state-${race.state}`}>
            {STATE_LABELS[race.state]}
          </span>
        </p>
        <p className="pk-data ss-meta">{raceMeta(race, now)}</p>

        {race.memory === null ? null : race.memory === 'locked' ? (
          <p className="ss-memory ss-memory-locked">
            <Icon name="LockSimple" size={15} />
            <span>
              Ce que tu as retenu de cette course fait partie du Pass Saison.{' '}
              <Link href="/offre" className="pk-link">
                Découvrir le Pass Saison
              </Link>
            </span>
          </p>
        ) : (
          <p className="ss-memory">
            <Icon name="BookmarkSimple" size={15} />
            <span>{memoryLine(race.memory)}</span>
          </p>
        )}

        <div className="ss-actions">
          {open && race.raceDayReached ? (
            <Link href={`${base}/apres-course`} className="pk-btn pk-button-primary">
              Faire mon bilan
            </Link>
          ) : null}
          {open && !race.raceDayReached ? (
            <Link
              href={race.hasPlan ? `${base}/plan` : `${base}/objectif`}
              className="pk-btn pk-button-primary"
            >
              {race.hasPlan ? 'Continuer ma préparation' : 'Démarrer la préparation'}
            </Link>
          ) : null}
          {open && !race.raceDayReached && race.hasPlan ? (
            <form action={setPreparationReadyAction}>
              <input type="hidden" name="participantRaceId" value={race.participantRaceId} />
              <input type="hidden" name="ready" value={race.state === 'ready' ? '0' : '1'} />
              <button type="submit" className="pk-btn pk-button-secondary">
                {race.state === 'ready' ? 'Pas encore prête' : 'Ma préparation est prête'}
              </button>
            </form>
          ) : null}
          {/* 04 §49 : la stratégie d'une course passée, gardée puis appliquée à une autre. */}
          {open ||
          race.memory === null ||
          race.memory === 'locked' ||
          race.memory.nutrition === null ? null : (
            <form action={keepStrategyAction}>
              <input type="hidden" name="participantRaceId" value={race.participantRaceId} />
              <input type="hidden" name="then" value="apply" />
              <button type="submit" className="pk-btn pk-button-primary">
                Réutiliser cette stratégie
              </button>
            </form>
          )}
          {open ? null : (
            <Link href={`${base}/apres-course`} className="pk-btn pk-button-secondary">
              Voir mon bilan
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
