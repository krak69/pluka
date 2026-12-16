import { getAdminPlatformCounters, listAdminAudit } from '@pluka/domain';
import Link from 'next/link';

import { AdminIcon, type AdminIconName } from '@/components/admin-icon';
import { AdminPageHeader, AdminSectionLabel } from '@/components/admin-page';
import { activityDays } from '@/lib/activity';
import { redirectOnReadError, requireAdminConsoleContext } from '@/lib/admin';

/**
 * Vue d'ensemble — `adminOverview` du prototype : « À traiter », « Plateforme »,
 * « Activité récente ».
 *
 * Chaque chiffre est un `count(*)` de `admin_platform_counters`, jamais une
 * estimation. Une file à zéro reste affichée : « rien à examiner » est une
 * information. Mais elle ne prend plus la place d'une file qui attend : les
 * files non vides viennent en premier, en cartes ; les files vides se
 * résument en une ligne « À jour », chacune restant un lien.
 *
 * Le prototype liste six lignes à traiter ; cinq ont un compteur en base. « 3
 * conflits de sources » n'en a pas — les conflits sont comptés avec les
 * extractions à examiner, qui les incluent.
 *
 * « Activité récente » relit le journal (§104), sans s'y inscrire : la
 * consultation des compteurs et du journal n'est pas journalisée (lot 4a).
 */
export const metadata = { title: 'Vue d’ensemble' };

/** Lignes affichées, une fois les gestes répétés regroupés. */
const RECENT_ROWS = 8;
/** Entrées lues pour les remplir : un import de 40 fiches ne doit pas tout manger. */
const RECENT_ENTRIES = 120;

interface TodoEntry {
  readonly count: number;
  /** Nom court de la file, pour la ligne « À jour ». */
  readonly queue: string;
  readonly href: string;
  readonly icon: AdminIconName;
  readonly one: string;
  readonly many: string;
}

export default async function OverviewPage() {
  const context = await requireAdminConsoleContext('/');
  const [counters, audit] = await Promise.all([
    getAdminPlatformCounters(context).catch(redirectOnReadError),
    listAdminAudit(context, { limit: RECENT_ENTRIES }).catch(redirectOnReadError),
  ]);

  const days = activityDays(audit, new Date(), RECENT_ROWS);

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

  const platform = [
    {
      label: 'Événements',
      value: counters.eventsTotal,
      detail: `${counters.eventsPublished.toLocaleString('fr-FR')} publié${counters.eventsPublished > 1 ? 's' : ''}`,
      href: '/evenements',
    },
    {
      label: 'Épreuves',
      value: counters.racesTotal,
      detail: `${counters.racesPublished.toLocaleString('fr-FR')} visible${counters.racesPublished > 1 ? 's' : ''} des coureurs`,
      href: '/evenements',
    },
    {
      label: 'Participations actives',
      value: counters.participationsActive,
      detail: 'Une par coureur et par course',
      href: '/utilisateurs',
    },
    {
      label: 'Organisations actives',
      value: counters.organizationsActive,
      detail: `sur ${counters.organizationsTotal.toLocaleString('fr-FR')}`,
      href: '/organisations',
    },
  ];

  return (
    <main className="ad-page">
      <AdminPageHeader
        title="Vue d’ensemble"
        lede="Ce qui attend une action de l’équipe PLUKA, puis l’état de la plateforme."
      />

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

      <AdminSectionLabel>Plateforme</AdminSectionLabel>

      <ul className="ad-counters">
        {platform.map((counter) => (
          <li key={counter.label}>
            <Link href={counter.href} className="ad-counter ad-counter-link">
              <span className="ad-counter-value">{counter.value.toLocaleString('fr-FR')}</span>
              <span className="ad-counter-label">{counter.label}</span>
              <span className="ad-counter-detail">{counter.detail}</span>
            </Link>
          </li>
        ))}
      </ul>

      <AdminSectionLabel>Activité récente</AdminSectionLabel>

      {days.length === 0 ? (
        <p className="ad-card-meta">Aucune action enregistrée pour l’instant.</p>
      ) : (
        <section className="ad-feed" aria-label="Activité récente, la plus récente en premier">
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
      )}
    </main>
  );
}
