import { listMyBagTemplates, type BagTemplateView } from '@pluka/domain';
import Link from 'next/link';

import {
  addBagTemplateItemsAction,
  removeBagTemplateAction,
  removeBagTemplateItemAction,
  renameBagTemplateAction,
} from '@/app/(shell)/bibliotheque/sacs/actions';
import { NewBagTemplateForm } from '@/app/(shell)/bibliotheque/sacs/new-template-form';
import { Icon } from '@/components/icon';
import { bagTemplatesContext } from '@/lib/library';
import { requireSession } from '@/lib/session';

/**
 * Bibliothèque · Sacs — « Mes sacs ». 00_PRODUCT_SPEC §20 ; 04_ENTITLEMENTS
 * §48 ; migration 0147 ; décisions produit du 2026-12-11.
 *
 * Des modèles de sacs — un nom et ce qu'il contient — à reprendre d'un clic
 * dans les sacs d'une course (« Depuis mes modèles »). On les crée ici, ou
 * depuis un sac de course (« Garder comme modèle »).
 *
 * Les lire est gratuit : un Pass Saison expiré garde ses modèles ; les créer et les
 * modifier relève du Pass Saison. Les formulaires marchent sans JavaScript.
 */
export const metadata = { title: 'Sacs · Bibliothèque' };

function pieces(count: number): string {
  return count === 1 ? '1 pièce' : `${String(count)} pièces`;
}

function Template({
  template,
  canEdit,
}: {
  readonly template: BagTemplateView;
  readonly canEdit: boolean;
}) {
  const titleId = `bt-${template.id}`;

  return (
    <section className="rn-panel" aria-labelledby={titleId}>
      <header className="rn-panel-head">
        <div className="rn-panel-heading">
          <h3 id={titleId} className="rn-panel-title">
            {template.name}
          </h3>
          <p className="rn-panel-sub">{pieces(template.items.length)}</p>
        </div>
      </header>

      {template.items.length === 0 ? (
        <p className="lb-empty">Ce modèle est vide.</p>
      ) : (
        <ul className="eq-list">
          {template.items.map((item) => (
            <li key={item.label} className="lb-row">
              <div className="lb-row-main">
                <span className="lb-row-label">{item.label}</span>
              </div>
              {item.quantity > 1 ? <span className="bg-qty-label">× {item.quantity}</span> : null}
              {canEdit ? (
                <form action={removeBagTemplateItemAction} className="eq-remove">
                  <input type="hidden" name="templateId" value={template.id} />
                  <input type="hidden" name="label" value={item.label} />
                  <button type="submit" aria-label={`Retirer ${item.label} de ${template.name}`}>
                    <Icon name="X" size={16} />
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canEdit ? (
        <>
          <form action={addBagTemplateItemsAction} className="bg-add">
            <input type="hidden" name="templateId" value={template.id} />
            <label htmlFor={`${titleId}-label`} className="pk-visually-hidden">
              Ajouter une pièce à {template.name}
            </label>
            <input
              id={`${titleId}-label`}
              name="label"
              className="eq-add-input"
              placeholder="Ajouter une pièce…"
              maxLength={120}
              required
              autoComplete="off"
            />
            <label htmlFor={`${titleId}-qty`} className="pk-visually-hidden">
              Quantité
            </label>
            <input
              id={`${titleId}-qty`}
              name="quantity"
              type="number"
              min={1}
              max={99}
              defaultValue={1}
              inputMode="numeric"
              className="eq-add-input bg-qty"
            />
            <button type="submit" className="pk-btn pk-button-secondary bg-add-button">
              + Ajouter
            </button>
          </form>

          <details className="bg-edit">
            <summary>Modifier le modèle</summary>
            <div className="bg-edit-body">
              <form action={renameBagTemplateAction} className="bg-add">
                <input type="hidden" name="templateId" value={template.id} />
                <label htmlFor={`${titleId}-name`} className="pk-visually-hidden">
                  Nom du modèle
                </label>
                <input
                  id={`${titleId}-name`}
                  name="name"
                  className="eq-add-input"
                  defaultValue={template.name}
                  maxLength={80}
                  required
                  autoComplete="off"
                />
                <button type="submit" className="pk-btn pk-button-secondary bg-add-button">
                  Renommer
                </button>
              </form>
              <form action={removeBagTemplateAction}>
                <input type="hidden" name="templateId" value={template.id} />
                <button type="submit" className="pk-btn pk-button-ghost bg-delete">
                  Supprimer ce modèle
                </button>
              </form>
              <p className="bg-form-note">
                Les sacs de tes courses n’en dépendent pas : ils gardent ce que tu y as mis.
              </p>
            </div>
          </details>
        </>
      ) : null}
    </section>
  );
}

export default async function BagTemplatesPage() {
  const session = await requireSession('/bibliotheque/sacs');
  const mine = await listMyBagTemplates(bagTemplatesContext(session));

  return (
    <div className="lb-page">
      <header className="lb-intro">
        <h2 className="lb-title">Mes sacs</h2>
        <p className="lb-sub">
          Tes sacs types — assistance, base vie, arrivée — à reprendre d’un clic dans les sacs de ta
          prochaine course, sans rien retaper.
        </p>
      </header>

      {mine.templates.length === 0 ? (
        <section className="rn-panel" aria-label="Mes modèles de sacs">
          <p className="lb-empty">
            {mine.canEdit
              ? 'Aucun modèle pour l’instant. Crée-en un ci-dessous, ou garde un sac de course comme modèle depuis Préparation › Sacs.'
              : 'Aucun modèle pour l’instant.'}
          </p>
        </section>
      ) : (
        mine.templates.map((template) => (
          <Template key={template.id} template={template} canEdit={mine.canEdit} />
        ))
      )}

      {mine.canEdit ? (
        <section className="rn-panel lb-new" aria-labelledby="bt-new-title">
          <header className="rn-panel-head">
            <div className="rn-panel-heading">
              <h3 id="bt-new-title" className="rn-panel-title">
                Créer un modèle
              </h3>
              <p className="rn-panel-sub">
                Ni point de course ni produits Nutrition : ceux-là viennent de la course et de ta
                stratégie.
              </p>
            </div>
          </header>
          <NewBagTemplateForm />
        </section>
      ) : (
        <section className="eq-locked" aria-label="Mes sacs avec le Pass Saison">
          <p>
            Avec le Pass Saison, garde tes sacs d’une course à l’autre : ton sac d’assistance de
            nuit, ton drop bag de base vie… et remplis le prochain d’un clic.
          </p>
          <Link href="/offre" className="pk-btn pk-button-secondary">
            Découvrir le Pass Saison
          </Link>
        </section>
      )}
    </div>
  );
}
