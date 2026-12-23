import { GEAR_CATEGORIES, type OutingDetail, type OutingEquipmentView } from '@pluka/domain';
import Link from 'next/link';

import { AddEquipmentForm } from '@/app/(shell)/courses/[participantRaceId]/preparation/materiel/add-equipment-form';
import {
  addOutingEquipmentAction,
  addOutingFromLibraryAction,
  copyRaceEquipmentAction,
  removeOutingEquipmentAction,
  setOutingEquipmentAction,
} from '@/app/(shell)/sorties/[outingId]/materiel/actions';
import { Icon } from '@/components/icon';
import { GEAR_CATEGORY_LABELS } from '@/lib/gear-categories';
import { readOuting, readOutingEquipment } from '@/lib/outings';

/**
 * Sortie · Matériel — 00_PRODUCT_SPEC §19.3 bis, §19.5 ; prototype,
 * `sortieTab: 'gear'` ; décisions produit du 2026-12-03.
 *
 * Une checklist comme le matériel personnel d'une course : cocher ce qui est
 * prêt, ajouter, retirer, reprendre « Mon matériel » d'un clic. Une sortie liée
 * reprend d'un geste le matériel de sa course, sans la modifier.
 *
 * Lisible avec la sortie ; la modifier demande le droit de modifier la sortie,
 * comme sa Nutrition. Sans ce droit, la liste reste lisible et l'écran dit ce
 * qui l'ouvre, au lieu de la masquer.
 */
export const metadata = { title: 'Matériel · Sortie' };

function Check({ ready }: { readonly ready: boolean }) {
  return (
    <span className={ready ? 'eq-box eq-box-on' : 'eq-box'} aria-hidden="true">
      {ready ? <Icon name="Check" size={14} /> : null}
    </span>
  );
}

function pieces(count: number): string {
  return count <= 1 ? `${String(count)} pièce` : `${String(count)} pièces`;
}

/** « 3 pièces prêtes sur 5 ». */
function readiness(ready: number, total: number): string {
  if (ready === 0) return `Aucune pièce prête sur ${String(total)}`;
  return `${pieces(ready)} ${ready > 1 ? 'prêtes' : 'prête'} sur ${String(total)}`;
}

/** Sans le droit de modifier la sortie : ce qui l'ouvre. */
function Unlock({ detail }: { readonly detail: OutingDetail }) {
  const race = detail.outing.linkedRace;
  // 04 §36 : le droit de la course ne couvre que ses deux sorties incluses ; seul le Pass Saison ouvre celle-ci.
  if (detail.notIncluded && race !== null) {
    return (
      <div className="onu-unlock">
        <p className="so-note">
          <Icon name="LockSimple" size={16} />{' '}
          {`Ton accès à ${race.name} couvre deux sorties rattachées, et celle-ci n’en fait pas partie : le Pass Saison ouvre le matériel de toutes tes sorties.`}
        </p>
        <Link href="/offre" className="pk-btn pk-button-secondary">
          Découvrir le Pass Saison
        </Link>
      </div>
    );
  }
  return (
    <div className="onu-unlock">
      <p className="so-note">
        <Icon name="LockSimple" size={16} />{' '}
        {race === null
          ? 'Préparer le matériel de tes sorties fait partie du Pass Saison.'
          : `Préparer le matériel de cette sortie fait partie du Race Pass de ${race.name}, ou du Pass Saison.`}
      </p>
      <Link
        href={race === null ? '/offre' : `/offre?course=${race.participantRaceId}`}
        className="pk-btn pk-button-secondary"
      >
        {race === null ? 'Découvrir le Pass Saison' : 'Débloquer avec le Race Pass'}
      </Link>
    </div>
  );
}

function Checklist({
  outingId,
  view,
}: {
  readonly outingId: string;
  readonly view: OutingEquipmentView;
}) {
  if (view.items.length === 0) {
    return (
      <p className="eq-empty">
        {view.canEdit
          ? 'Ta liste est vide. Ajoute ce que tu emportes : sac, flasques, coupe-vent, frontale…'
          : 'Ta liste est vide.'}
      </p>
    );
  }
  return (
    <ul className="eq-list">
      {view.items.map((item) => (
        <li key={item.id} className="eq-row">
          {view.canEdit ? (
            <form action={setOutingEquipmentAction} className="eq-toggle">
              <input type="hidden" name="outingId" value={outingId} />
              <input type="hidden" name="equipmentId" value={item.id} />
              <input type="hidden" name="ready" value={item.ready ? 'false' : 'true'} />
              <button type="submit" className="eq-check" aria-pressed={item.ready}>
                <Check ready={item.ready} />
                <span className={item.ready ? 'eq-label eq-label-done' : 'eq-label'}>
                  {item.label}
                </span>
              </button>
            </form>
          ) : (
            <span className="eq-check ome-static">
              <Check ready={item.ready} />
              <span className={item.ready ? 'eq-label eq-label-done' : 'eq-label'}>
                {item.label}
              </span>
              <span className="pk-visually-hidden">
                {item.ready ? ' : prête' : ' : à préparer'}
              </span>
            </span>
          )}
          {view.canEdit ? (
            <form action={removeOutingEquipmentAction} className="eq-remove">
              <input type="hidden" name="outingId" value={outingId} />
              <input type="hidden" name="equipmentId" value={item.id} />
              <button type="submit" aria-label={`Retirer ${item.label}`}>
                <Icon name="X" size={16} />
              </button>
            </form>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** « Mon matériel » pas encore dans la sortie : un clic par pièce, ou tout d'un coup. */
function FromLibrary({
  outingId,
  view,
}: {
  readonly outingId: string;
  readonly view: OutingEquipmentView;
}) {
  return (
    <section className="so-card so-side ome-library" aria-labelledby="ome-library-title">
      <div className="eq-from-library-head">
        <h2 id="ome-library-title" className="so-side-title">
          Depuis mon matériel
        </h2>
        <form action={addOutingFromLibraryAction}>
          <input type="hidden" name="outingId" value={outingId} />
          {view.fromLibrary.map((item) => (
            <input key={item.id} type="hidden" name="itemId" value={item.id} />
          ))}
          <button type="submit" className="eq-add-all">
            Tout ajouter ({view.fromLibrary.length})
          </button>
        </form>
      </div>
      {GEAR_CATEGORIES.map((category) => {
        const items = view.fromLibrary.filter((item) => item.category === category);
        if (items.length === 0) return null;
        return (
          <div key={category} className="eq-chip-group">
            <p className="eq-chip-group-title">{GEAR_CATEGORY_LABELS[category]}</p>
            <ul className="eq-chips">
              {items.map((item) => (
                <li key={item.id}>
                  <form action={addOutingFromLibraryAction}>
                    <input type="hidden" name="outingId" value={outingId} />
                    <input type="hidden" name="itemId" value={item.id} />
                    <button type="submit" aria-label={`Ajouter ${item.label} à cette sortie`}>
                      + {item.label}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

export default async function OutingEquipmentPage({
  params,
}: {
  readonly params: Promise<{ readonly outingId: string }>;
}) {
  const { outingId } = await params;
  const detail = await readOuting(outingId);
  const view = await readOutingEquipment(outingId);
  const race = detail.outing.linkedRace;
  const percent = view.total === 0 ? 0 : Math.round((view.ready / view.total) * 100);
  const fromRace = view.canEdit && race !== null ? view.fromRace : null;
  const hasAside = fromRace !== null || (view.canEdit && view.fromLibrary.length > 0);

  return (
    <div className={hasAside ? 'so-layout' : undefined}>
      <div className="so-main">
        <section className="so-card so-block" aria-labelledby="ome-title">
          <header className="so-block-head">
            <p className="pk-label">Matériel</p>
            <h2 id="ome-title" className="so-card-title">
              Ce que tu emportes
            </h2>
            <p className="so-card-sub">
              {view.total === 0
                ? 'Une checklist pour ne rien oublier au départ de ta sortie.'
                : readiness(view.ready, view.total)}
            </p>
          </header>

          {view.total === 0 ? null : (
            <div
              className="eq-bar"
              role="progressbar"
              aria-label="Matériel prêt"
              aria-valuemin={0}
              aria-valuemax={view.total}
              aria-valuenow={view.ready}
            >
              <span style={{ width: `${String(percent)}%` }} />
            </div>
          )}

          <Checklist outingId={outingId} view={view} />

          {view.canEdit ? (
            <AddEquipmentForm
              action={addOutingEquipmentAction}
              fields={{ outingId }}
              savesToLibrary={view.savesToLibrary}
              saveLabel="Garder dans mon matériel, pour mes prochaines sorties et courses"
              placeholder="Ajouter une pièce à cette sortie…"
            />
          ) : (
            <Unlock detail={detail} />
          )}
        </section>
      </div>

      {hasAside ? (
        <aside className="so-aside" aria-label="Ajouter du matériel">
          {fromRace === null || race === null ? null : (
            <section className="so-card so-side" aria-labelledby="ome-race-title">
              <h2 id="ome-race-title" className="so-side-title">
                Depuis ta course
              </h2>
              {fromRace.missing === 0 ? (
                <p className="so-side-text">
                  {race.name}&nbsp;: tout le matériel de ta course est dans cette sortie.
                </p>
              ) : (
                <>
                  <p className="so-side-text">
                    {race.name}&nbsp;: {pieces(fromRace.missing)} de matériel, celui de
                    l’organisation et le tien, pas encore dans cette sortie. Reprises d’un geste,
                    décochées&nbsp;; ta course n’en sera pas modifiée.
                  </p>
                  <form action={copyRaceEquipmentAction}>
                    <input type="hidden" name="outingId" value={outingId} />
                    <button type="submit" className="pk-btn pk-button-secondary so-side-button">
                      Reprendre le matériel de ma course
                    </button>
                  </form>
                </>
              )}
            </section>
          )}
          {view.canEdit && view.fromLibrary.length > 0 ? (
            <FromLibrary outingId={outingId} view={view} />
          ) : null}
        </aside>
      ) : null}
    </div>
  );
}
