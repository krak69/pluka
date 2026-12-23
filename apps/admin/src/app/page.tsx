import {
  getAdminBetaUsage,
  getAdminPlatformCounters,
  getAdminPlatformTrends,
  getMyStaffRole,
  listAdminAudit,
  listAdminJobs,
  listAdminUpcomingEditions,
} from '@pluka/domain';
import Link from 'next/link';

import { AdminIcon, type AdminIconName } from '@/components/admin-icon';
import { AdminPageHeader, AdminSectionLabel } from '@/components/admin-page';
import { AdminStatus, jobTypeLabel } from '@/components/admin-status';
import { TrendBars } from '@/components/trend-bars';
import { activityDays, type ActivityDay } from '@/lib/activity';
import { adminConsoleContext, redirectOnReadError, staffTeamContext } from '@/lib/admin';
import { share } from '@/lib/beta-usage';
import { compareLastWeeks, countdown, parisDay, percentOf } from '@/lib/dashboard';
import { dateTime } from '@/lib/format';
import { requireSession } from '@/lib/session';

import { editionDates } from './evenements/[eventId]/event-overview';

/**
 * Vue d'ensemble — le tableau de bord de l'équipe PLUKA.
 *
 * Le prototype (`adminOverview`) pose trois blocs : « À traiter »,
 * « Plateforme », « Activité récente ». Ils restent, dans cet ordre de
 * priorité, et le tableau de bord les complète (0164) :
 *
 * - « Cette semaine » : les gestes clés de la semaine contre la précédente ;
 * - « Tendances » : douze semaines de comptes, personnes actives, Plans et
 *   questions, en petits multiples d'une seule teinte ;
 * - « Prochains départs » : les éditions des 12 mois, inscrits, activés,
 *   avec un Plan — de quoi voir une course qui ne démarre pas ;
 * - « Bêta », « Droits en cours », « Traitements ».
 *
 * Sur mobile, l'essentiel seulement : à traiter, quatre chiffres, les trois
 * prochains départs, cinq lignes d'activité. Le reste ne s'affiche qu'à
 * partir de 1100 px (`ad-dash-wide`).
 *
 * Tout est un total : aucune ligne ne nomme une personne en dehors du
 * journal, déjà lu ici. La consultation n'est pas journalisée (lot 4a).
 * Les chiffres de la bêta (mesure d'usage, 0163) ne sont lus que par PLUKA
 * admin : le support voit le nombre de testeurs, pas leur parcours.
 */
export const metadata = { title: 'Vue d’ensemble' };

const RECENT_ROWS = 10;
const RECENT_ROWS_MOBILE = 5;
/** Entrées lues pour remplir l'activité : un import de 40 fiches ne doit pas tout manger. */
const RECENT_ENTRIES = 160;
const TREND_WEEKS = 12;
/** Un an : pendant la bêta, les départs sont loin, et la mise en route se voit tôt. */
const UPCOMING_DAYS = 365;
const UPCOMING_SHOWN = 8;
const UPCOMING_MOBILE = 3;
const JOBS_SHOWN = 5;

interface TodoEntry {
  readonly count: number;
  readonly queue: string;
  readonly href: string;
  readonly icon: AdminIconName;
  readonly one: string;
  readonly many: string;
}

const TIME = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Paris',
});

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString('fr-FR')} ${count > 1 ? many : one}`;
}

function ActivityFeed({
  days,
  label,
}: {
  readonly days: readonly ActivityDay[];
  readonly label: string;
}) {
  if (days.length === 0) {
    return <p className="ad-card-meta">Aucune action enregistrée pour l’instant.</p>;
  }
  return (
    <section className="ad-feed" aria-label={label}>
      {days.map((group) => (
        <div key={group.key} className="ad-feed-day">
          <h3 className="ad-feed-day-label">{group.label}</h3>
          <ol className="ad-feed-rows">
            {group.rows.map((row) => {
              const sentence = (
                <>
                  <span className="ad-feed-actor">{row.actor}</span> {row.label}
                  {row.count > 1 ? (
                    <span className="ad-feed-count" aria-label={`${String(row.count)} fois`}>
                      ×{row.count}
                    </span>
                  ) : null}
                </>
              );
              return (
                <li key={row.key} className="ad-feed-row">
                  <time className="ad-feed-time">{row.time}</time>
                  <span className="ad-feed-what">
                    {row.href === null ? (
                      sentence
                    ) : (
                      <Link href={row.href} className="ad-feed-link">
                        {sentence}
                      </Link>
                    )}
                    {row.context === null ? null : (
                      <span className="ad-feed-context">{row.context}</span>
                    )}
                  </span>
                  {row.family === null ? null : (
                    <span className="ad-feed-family">{row.family}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
      <p className="ad-feed-more">
        <Link href="/parametres/journal" className="pk-link">
          Tout le journal
        </Link>
      </p>
    </section>
  );
}

export default async function OverviewPage() {
  const session = await requireSession('/');
  const context = adminConsoleContext(session);
  // L'heure du serveur, passée au domaine (AGENTS §35).
  const now = new Date();
  const today = parisDay(now);

  const [counters, audit, trends, upcoming, jobs, staffRole] = await Promise.all([
    getAdminPlatformCounters(context).catch(redirectOnReadError),
    listAdminAudit(context, { limit: RECENT_ENTRIES }).catch(redirectOnReadError),
    getAdminPlatformTrends(context, { weeks: TREND_WEEKS }, now.toISOString()).catch(
      redirectOnReadError,
    ),
    listAdminUpcomingEditions(context, { days: UPCOMING_DAYS }, today).catch(redirectOnReadError),
    listAdminJobs(context, { limit: 50 }).catch(redirectOnReadError),
    getMyStaffRole(staffTeamContext(session)),
  ]);
  // La mesure d'usage de la bêta est réservée à PLUKA admin (0163).
  const betaUsage =
    staffRole === 'support'
      ? null
      : await getAdminBetaUsage(context, { weeks: 2 }).catch(redirectOnReadError);

  const { weeks, audience } = trends;
  const series = (pick: (week: (typeof weeks)[number]) => number) =>
    weeks.map((week) => ({ weekStart: week.weekStart, value: pick(week) }));

  const todo: readonly TodoEntry[] = [
    {
      count: counters.candidatesPending,
      href: '/validation',
      queue: 'Validation',
      icon: 'CheckSquareOffset',
      one: 'extraction à examiner',
      many: 'extractions à examiner',
    },
    {
      count: counters.jobsFailed,
      href: '/traitements',
      queue: 'Traitements',
      icon: 'XCircle',
      one: 'traitement en erreur',
      many: 'traitements en erreur',
    },
    {
      count: counters.reportsOpen,
      href: '/signalements',
      queue: 'Signalements',
      icon: 'Flag',
      one: 'signalement communauté',
      many: 'signalements communauté',
    },
    {
      count: counters.sourcesFailed,
      href: '/sources',
      queue: 'Sources',
      icon: 'Files',
      one: 'source en erreur',
      many: 'sources en erreur',
    },
    {
      count: counters.productsDraft,
      href: '/produits/a-verifier',
      queue: 'Banque Nutrition',
      icon: 'Package',
      one: 'produit nutrition à vérifier',
      many: 'produits nutrition à vérifier',
    },
  ];
  const pending = todo.filter((entry) => entry.count > 0);
  const clear = todo.filter((entry) => entry.count === 0);

  const active = compareLastWeeks(weeks.map((week) => week.activeUsers));
  const plans = compareLastWeeks(weeks.map((week) => week.plansGenerated));
  const questions = compareLastWeeks(weeks.map((week) => week.questionsAsked));
  const races = compareLastWeeks(weeks.map((week) => week.racesAdded));

  // Quatre chiffres sur mobile, six sur grand écran.
  const pulse = [
    {
      label: 'Comptes',
      value: audience.accountsTotal,
      detail: `+${audience.accountsLast7Days.toLocaleString('fr-FR')} en 7 jours`,
      href: '/utilisateurs',
      wide: false,
    },
    {
      label: 'Personnes actives cette semaine',
      value: active.current,
      detail: `${active.delta} sur la semaine passée (${active.previous.toLocaleString('fr-FR')})`,
      href: null,
      wide: false,
    },
    {
      label: 'Plans calculés cette semaine',
      value: plans.current,
      detail: `${plans.delta} sur la semaine passée (${plans.previous.toLocaleString('fr-FR')})`,
      href: null,
      wide: false,
    },
    {
      label: 'Participations actives',
      value: counters.participationsActive,
      detail: 'Une par coureur et par course',
      href: '/utilisateurs',
      wide: false,
    },
    {
      label: 'Courses ajoutées cette semaine',
      value: races.current,
      detail: `${races.delta} sur la semaine passée (${races.previous.toLocaleString('fr-FR')})`,
      href: null,
      wide: true,
    },
    {
      label: 'Questions à PLUKA cette semaine',
      value: questions.current,
      detail: `${questions.delta} sur la semaine passée (${questions.previous.toLocaleString('fr-FR')})`,
      href: null,
      wide: true,
    },
  ];

  const platform = [
    {
      label: 'Événements',
      value: counters.eventsTotal,
      detail: plural(counters.eventsPublished, 'publié', 'publiés'),
      href: '/evenements',
    },
    {
      label: 'Épreuves',
      value: counters.racesTotal,
      detail: `${counters.racesPublished.toLocaleString('fr-FR')} visible${counters.racesPublished > 1 ? 's' : ''} des coureurs`,
      href: '/evenements',
    },
    {
      label: 'Éditions',
      value: counters.editionsTotal,
      detail: 'toutes années',
      href: '/evenements',
    },
    {
      label: 'Organisations actives',
      value: counters.organizationsActive,
      detail: `sur ${counters.organizationsTotal.toLocaleString('fr-FR')}`,
      href: '/organisations',
    },
  ];

  const rights = [
    { label: 'Race Pass', value: audience.racePassActive },
    { label: 'Pass Saison', value: audience.plusActive },
    { label: 'Pass Édition', value: audience.organizerIncludedActive },
  ];
  const rightsMax = Math.max(1, ...rights.map((right) => right.value));

  const openJobs = jobs
    .filter((job) => job.status !== 'completed' && job.status !== 'cancelled')
    .slice(0, JOBS_SHOWN);
  const lastCompleted = jobs.find((job) => job.status === 'completed');

  const planShare =
    betaUsage === null
      ? null
      : (betaUsage.steps.find((step) => step.step === 'plan_generated')?.testers ?? 0);
  const betaActiveNow = betaUsage?.weeks.at(-1)?.activeTesters ?? 0;

  return (
    <main className="ad-page ad-dash">
      <AdminPageHeader
        title="Vue d’ensemble"
        lede="Ce qui attend une action de l’équipe PLUKA, puis la marche de la plateforme."
        aside={<span className="ad-dash-stamp">Chiffres de {TIME.format(now)}</span>}
      />

      {/* ── À traiter ─────────────────────────────────────────────── */}
      <AdminSectionLabel>À traiter</AdminSectionLabel>

      {pending.length === 0 ? (
        <div className="ad-todo-clear" role="status">
          <AdminIcon name="CheckCircle" size={20} />
          <span>
            <strong>Rien à traiter.</strong> Toutes les files de l’équipe sont à jour.
          </span>
        </div>
      ) : (
        <ul className="ad-todo">
          {pending.map((entry) => (
            <li key={entry.href}>
              <Link href={entry.href} className="ad-todo-row ad-todo-row-warn">
                <AdminIcon name={entry.icon} size={19} />
                <span className="ad-todo-label">
                  {entry.count.toLocaleString('fr-FR')} {entry.count === 1 ? entry.one : entry.many}
                </span>
                <span className="ad-todo-arrow" aria-hidden="true">
                  <AdminIcon name="ArrowRight" size={16} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {clear.length === 0 ? null : (
        <p className="ad-todo-uptodate">
          <span className="ad-todo-uptodate-label">À jour</span>
          {clear.map((entry, index) => (
            <span key={entry.href}>
              {index === 0 ? null : <span aria-hidden="true"> · </span>}
              <Link href={entry.href} className="pk-link">
                {entry.queue}
              </Link>
            </span>
          ))}
        </p>
      )}

      {/* ── Cette semaine ─────────────────────────────────────────── */}
      <AdminSectionLabel>Cette semaine</AdminSectionLabel>

      <ul className="ad-counters ad-dash-pulse">
        {pulse.map((counter) => {
          const body = (
            <>
              <span className="ad-counter-value">{counter.value.toLocaleString('fr-FR')}</span>
              <span className="ad-counter-label">{counter.label}</span>
              <span className="ad-counter-detail">{counter.detail}</span>
            </>
          );
          return (
            <li key={counter.label} className={counter.wide ? 'ad-dash-wide' : undefined}>
              {counter.href === null ? (
                <div className="ad-counter">{body}</div>
              ) : (
                <Link href={counter.href} className="ad-counter ad-counter-link">
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>

      {/* Deux colonnes sur grand écran : l'essentiel à gauche, dans l'ordre du
          mobile ; le détail à droite, absent du mobile. */}
      <div className="ad-dash-columns">
        <div className="ad-dash-main">
          <section className="ad-dash-panel ad-dash-wide" aria-labelledby="dash-trends">
            <h2 id="dash-trends" className="ad-dash-panel-title">
              Tendances · {TREND_WEEKS} semaines
            </h2>
            <div className="ad-dash-trends">
              <TrendBars
                title="Comptes créés"
                unit={['compte', 'comptes']}
                points={series((week) => week.newAccounts)}
              />
              <TrendBars
                title="Personnes actives"
                unit={['personne', 'personnes']}
                points={series((week) => week.activeUsers)}
              />
              <TrendBars
                title="Plans calculés"
                unit={['Plan', 'Plans']}
                points={series((week) => week.plansGenerated)}
              />
              <TrendBars
                title="Questions à PLUKA"
                unit={['question', 'questions']}
                points={series((week) => week.questionsAsked)}
              />
            </div>
            <p className="ad-card-meta">
              Une personne est active quand elle franchit au moins une étape dans la semaine (du
              lundi au dimanche, heure de Paris). Les étapes sont enregistrées depuis le 16 décembre
              2026, reprises pour ce qui existait avant.
            </p>
          </section>

          <section className="ad-dash-panel" aria-labelledby="dash-upcoming">
            <h2 id="dash-upcoming" className="ad-dash-panel-title">
              Prochains départs · 12 mois
            </h2>
            {upcoming.length === 0 ? (
              <p className="ad-card-meta">Aucune édition ne part dans les 12 prochains mois.</p>
            ) : (
              <ol className="ad-dash-upcoming">
                {upcoming.slice(0, UPCOMING_SHOWN).map((edition, index) => (
                  <li
                    key={edition.editionId}
                    className={
                      index >= UPCOMING_MOBILE
                        ? 'ad-dash-upcoming-row ad-dash-wide'
                        : 'ad-dash-upcoming-row'
                    }
                  >
                    <span className="ad-dash-countdown">{countdown(edition.startDate, today)}</span>
                    <span className="ad-dash-upcoming-main">
                      <Link
                        href={`/evenements/${edition.eventId}`}
                        className="ad-dash-upcoming-name"
                      >
                        {edition.eventName} {edition.year}
                      </Link>
                      <span className="ad-row-meta">
                        {editionDates(edition)} ·{' '}
                        {plural(edition.racesCount, 'épreuve', 'épreuves')}
                      </span>
                    </span>
                    <span className="ad-dash-upcoming-figures">
                      <span>
                        <strong>{edition.participations.toLocaleString('fr-FR')}</strong> inscrits
                      </span>
                      <span>
                        <strong>{percentOf(edition.activated, edition.participations)}</strong>
                        {' activés'}
                      </span>
                      <span className="ad-dash-wide-inline">
                        <strong>{percentOf(edition.withPlan, edition.activated)}</strong>
                        {' des activés avec un Plan'}
                      </span>
                    </span>
                    <span className="ad-dash-wide-inline">
                      <AdminStatus domain="edition" status={edition.status} />
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <p className="ad-dash-panel-link">
              <Link href="/evenements" className="pk-link">
                Tous les événements
              </Link>
            </p>
          </section>

          <section className="ad-dash-panel" aria-labelledby="dash-activity">
            <h2 id="dash-activity" className="ad-dash-panel-title">
              Activité récente
            </h2>
            <div className="ad-dash-wide">
              <ActivityFeed
                days={activityDays(audit, now, RECENT_ROWS)}
                label="Activité récente, la plus récente en premier"
              />
            </div>
            <div className="ad-dash-narrow">
              <ActivityFeed
                days={activityDays(audit, now, RECENT_ROWS_MOBILE)}
                label="Activité récente, la plus récente en premier"
              />
            </div>
          </section>
        </div>

        <div className="ad-dash-side ad-dash-wide">
          <section className="ad-dash-panel" aria-labelledby="dash-beta">
            <h2 id="dash-beta" className="ad-dash-panel-title">
              Bêta
            </h2>
            <dl className="ad-dash-facts">
              <div>
                <dt>Testeurs</dt>
                <dd>{audience.betaTesters.toLocaleString('fr-FR')}</dd>
              </div>
              <div>
                <dt>Réservations sans compte</dt>
                <dd>{audience.betaReservations.toLocaleString('fr-FR')}</dd>
              </div>
              {betaUsage === null ? null : (
                <>
                  <div>
                    <dt>Actifs cette semaine</dt>
                    <dd>{betaActiveNow.toLocaleString('fr-FR')}</dd>
                  </div>
                  <div>
                    <dt>Ont calculé un Plan</dt>
                    <dd>
                      {share(planShare ?? 0, betaUsage.totalTesters)} %
                      <span className="ad-dash-fact-detail">
                        {' '}
                        ({planShare ?? 0} sur {betaUsage.totalTesters})
                      </span>
                    </dd>
                  </div>
                </>
              )}
            </dl>
            <p className="ad-dash-panel-link">
              <Link
                href={betaUsage === null ? '/utilisateurs/beta' : '/utilisateurs/usage'}
                className="pk-link"
              >
                {betaUsage === null ? 'Testeurs bêta' : 'Usage de la bêta'}
              </Link>
            </p>
          </section>

          <section className="ad-dash-panel" aria-labelledby="dash-rights">
            <h2 id="dash-rights" className="ad-dash-panel-title">
              Droits en cours
            </h2>
            <ul className="ad-dash-meters">
              {rights.map((right) => (
                <li key={right.label} className="ad-dash-meter">
                  <span className="ad-dash-meter-label">{right.label}</span>
                  <span className="ad-usage-track" aria-hidden="true">
                    <span
                      className="ad-usage-bar"
                      style={{ width: `${String(Math.round((right.value / rightsMax) * 100))}%` }}
                    />
                  </span>
                  <span className="ad-dash-meter-value">{right.value.toLocaleString('fr-FR')}</span>
                </li>
              ))}
            </ul>
            <p className="ad-card-meta">
              Ouverts ces {TREND_WEEKS} semaines :{' '}
              {plural(
                weeks.reduce((sum, week) => sum + week.racePasses, 0),
                'Race Pass',
                'Race Pass',
              )}
              ,{' '}
              {plural(
                weeks.reduce((sum, week) => sum + week.plusStarted, 0),
                'Pass Saison',
                'Pass Saison',
              )}
              .
            </p>
          </section>

          <section className="ad-dash-panel ad-dash-wide" aria-labelledby="dash-platform">
            <h2 id="dash-platform" className="ad-dash-panel-title">
              Plateforme
            </h2>
            <ul className="ad-dash-list">
              {platform.map((counter) => (
                <li key={counter.label}>
                  <Link href={counter.href} className="ad-dash-list-row">
                    <span className="ad-dash-list-label">{counter.label}</span>
                    <span className="ad-dash-list-detail">{counter.detail}</span>
                    <span className="ad-dash-list-value">
                      {counter.value.toLocaleString('fr-FR')}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="ad-dash-panel ad-dash-wide" aria-labelledby="dash-jobs">
            <h2 id="dash-jobs" className="ad-dash-panel-title">
              Traitements
            </h2>
            {openJobs.length === 0 ? (
              <p className="ad-card-meta">
                Aucun traitement en attente ni en erreur.
                {lastCompleted === undefined
                  ? null
                  : ` Dernier terminé : ${jobTypeLabel(lastCompleted.jobType)}, ${dateTime(lastCompleted.completedAt ?? lastCompleted.createdAt)}.`}
              </p>
            ) : (
              <ul className="ad-dash-list">
                {openJobs.map((job) => (
                  <li key={job.jobId} className="ad-dash-job">
                    <span className="ad-dash-job-main">
                      <span className="ad-dash-list-label">{jobTypeLabel(job.jobType)}</span>
                      <span className="ad-row-meta">
                        {[job.eventName, job.sourceTitle].filter(Boolean).join(' · ') ||
                          dateTime(job.createdAt)}
                      </span>
                    </span>
                    <AdminStatus domain="job" status={job.status} />
                  </li>
                ))}
              </ul>
            )}
            <p className="ad-dash-panel-link">
              <Link href="/traitements" className="pk-link">
                Tous les traitements
              </Link>
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
