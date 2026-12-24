import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { RunnerHeader } from '@/components/page-headers';
import { SiteFooter } from '@/components/site-footer';
import * as home from '@/content/homepage';
import { CGV_PUBLISHED, LEGAL, SELLER, sellerComplete } from '@/content/legal';
import { OFFERS } from '@/content/offers';

/**
 * Conditions générales de vente — 2026-12-22.
 *
 * Elles décrivent la grille commerciale du 2026-12-16 (docs/GRILLE_COMMERCIALE
 * _2026-12-16.md, 00_PRODUCT_SPEC §6) : offres, achats refusés, crédit du Race
 * Pass, renouvellement, résiliation et fin d'un Pass Saison. Rien n'y est
 * ajouté que la grille ne dise. Le Pass Édition, vendu aux organisations sur
 * devis, n'en relève pas.
 *
 * Le vendeur n'est pas encore identifié (aucune vente pendant la bêta) : la
 * page affiche « à compléter » et n'est pas indexée tant que `SELLER` est
 * incomplet. Texte à faire relire par un juriste avant l'ouverture des ventes,
 * en particulier la rétractation et la garantie de conformité.
 */
export function generateMetadata(): Metadata {
  return {
    title: 'Conditions générales de vente — PLUKA',
    robots: sellerComplete() ? undefined : { index: false, follow: false },
  };
}

const TODO = '[à compléter]';

function day(date: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

export default function SalesTermsPage() {
  if (!CGV_PUBLISHED) notFound();
  const email = LEGAL.privacyEmail;
  const mail = email === null ? TODO : <a href={`mailto:${email}`}>{email}</a>;
  const { racePass, season } = OFFERS;

  return (
    <div className="lp-shell">
      <RunnerHeader />

      <main className="lp-main lp-legal">
        <h1>Conditions générales de vente</h1>
        <p className="lp-legal-meta">Mise à jour le {day(LEGAL.updatedOn)}</p>

        <p>
          <strong>Pendant la bêta, aucune vente n’est ouverte.</strong> Ces conditions
          s’appliqueront à l’ouverture des paiements. Les testeurs invités ont l’accès complet,
          gratuitement, jusqu’à la date annoncée ; à son terme, ils retrouvent leur niveau normal,
          sans perte de données.
        </p>

        <h2>Le vendeur</h2>
        <p>
          PLUKA est vendu par {LEGAL.editorName ?? TODO}, {SELLER.status ?? TODO},{' '}
          {SELLER.address ?? TODO}. Contact : {mail}. Voir aussi les{' '}
          <Link href="/mentions-legales">mentions légales</Link>.
        </p>

        <h2>Ce que couvrent ces conditions</h2>
        <p>
          Elles s’appliquent aux achats faits en ligne, dans l’application PLUKA, par un particulier
          : le Race Pass et le Pass Saison. Elles complètent les{' '}
          <Link href="/cgu">conditions d’utilisation</Link>, qui valent pour tout compte, payant ou
          non.
        </p>
        <p>
          Le Pass Édition, par lequel une organisation offre la préparation à ses coureurs, se
          conclut sur devis avec l’organisation. Il n’est pas régi par ces conditions.
        </p>

        <h2>Les offres et leurs prix</h2>
        <ul>
          <li>
            <strong>{racePass.name}</strong> — {racePass.price} {racePass.unit}. Il ouvre la
            préparation complète d’une course, pour une participation. Il reste attaché à cette
            participation après la course et ne vaut pas pour l’édition suivante.
          </li>
          <li>
            <strong>{season.name} annuel</strong> — {season.annual.price} {season.annual.unit},
            payés en une fois.
          </li>
          <li>
            <strong>{season.name} mensuel</strong> — {season.monthly.price} {season.monthly.unit}.
            Il donne exactement les mêmes droits que l’annuel : toutes vos courses et vos sorties.
          </li>
        </ul>
        <p>
          Le détail de chaque offre figure sur la <Link href="/tarifs">page Tarifs</Link> et dans
          l’application au moment de l’achat. Les prix sont indiqués toutes taxes comprises (
          {SELLER.vatNotice ?? TODO}). Le prix applicable est celui affiché au moment de la
          commande. Les informations officielles d’une course, ses alertes, ses sources et son
          matériel obligatoire ne sont jamais payants.
        </p>

        <h2>Commande et paiement</h2>
        <p>
          La commande se passe dans l’application, depuis votre compte. Le paiement se fait par
          carte bancaire auprès d’un prestataire de paiement sécurisé ; PLUKA ne conserve pas vos
          données de carte. L’accès s’ouvre dès que le paiement est confirmé, et un e-mail vous le
          confirme.
        </p>

        <h2>Achats qui ne sont pas proposés</h2>
        <p>Pour ne jamais vous faire payer deux fois la même chose, l’application refuse :</p>
        <ul>
          <li>
            un Race Pass sur une course dont la préparation vous est offerte par l’organisation ;
          </li>
          <li>un Race Pass quand un Pass Saison est actif ;</li>
          <li>un second Race Pass pour la même participation ;</li>
          <li>un second Pass Saison quand un Pass Saison est actif, annuel ou mensuel.</li>
        </ul>

        <h2>Un Race Pass déduit du Pass Saison annuel</h2>
        <p>
          Si vous avez déjà payé un Race Pass, son prix est déduit d’un Pass Saison annuel acheté
          ensuite : vous payez le prix de l’annuel moins celui du Race Pass. Un seul Race Pass est
          déduit par achat, et un même Race Pass une seule fois. La déduction ne s’applique ni au
          Pass Saison mensuel, ni à un renouvellement, ni à un Race Pass remboursé. Elle est
          calculée par PLUKA et affichée avant le paiement.
        </p>

        <h2>Renouvellement et résiliation du Pass Saison</h2>
        <ul>
          <li>
            L’annuel se renouvelle automatiquement tous les 12 mois, au prix alors en vigueur. Un
            e-mail vous prévient entre trois mois et un mois avant l’échéance, avec sa date, son
            montant et la possibilité de ne pas renouveler.
          </li>
          <li>Le mensuel se prolonge d’un mois à chaque prélèvement confirmé, sans engagement.</li>
          <li>
            Avant le premier paiement, le renouvellement, son montant et sa date vous sont annoncés,
            et vous acceptez que votre carte serve aux échéances suivantes.
          </li>
          <li>
            Vous pouvez résilier à tout moment, en ligne, gratuitement, depuis votre profil. Vos
            droits restent ouverts jusqu’à la fin de la période déjà payée. Si un prélèvement
            échoue, ils s’arrêtent à la fin de la période payée.
          </li>
        </ul>

        <h2>Après la fin d’un Pass Saison</h2>
        <p>
          Aucune donnée n’est supprimée. Vous relisez toute votre préparation, et vous gardez ce que
          l’accès gratuit permet : modifier votre objectif et vos arrêts, partager vos temps de
          passage. Les fonctions avancées (édition avancée du plan, nutrition, préparation,
          assistance, conditions, exports, nouvelles sorties) se rouvrent avec un nouveau droit ; le
          lien de votre accompagnant est désactivé, puis réactivé à ce moment.
        </p>

        <h2>Droit de rétractation</h2>
        <p>
          En tant que consommateur, vous disposez de 14 jours à compter de l’achat pour vous
          rétracter, sans avoir à vous justifier, en écrivant à {mail}. Le remboursement intervient
          dans les 14 jours, par le moyen de paiement utilisé.
        </p>
        <p>
          L’accès s’ouvrant dès le paiement, l’application vous demande, avant de payer, de
          confirmer que vous voulez en profiter tout de suite. Dans ce cas, et comme la loi le
          prévoit, une rétractation pendant le délai peut donner lieu au paiement de la part du
          service déjà fournie, et le droit de rétractation prend fin lorsque le service a été
          entièrement fourni.
        </p>

        <h2>Garantie et réclamations</h2>
        <p>
          PLUKA est tenu de la garantie légale de conformité des contenus et services numériques.
          Pour toute réclamation, écrivez d’abord à {mail} : nous cherchons une solution amiable. À
          défaut, vous pouvez recourir gratuitement au médiateur de la consommation :{' '}
          {SELLER.mediator ?? TODO}.
        </p>

        <h2>Droit applicable</h2>
        <p>
          Ces conditions sont soumises au droit français. Si vous êtes consommateur, vous pouvez
          saisir notamment le tribunal de votre domicile.
        </p>
      </main>

      <SiteFooter
        tagline={home.footerTagline}
        columns={home.footerColumns}
        domain="pluka.run"
        disclaimer={home.footerDisclaimer}
      />
    </div>
  );
}
