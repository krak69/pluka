import type { Metadata } from 'next';
import Link from 'next/link';

import { RunnerHeader } from '@/components/page-headers';
import { SiteFooter } from '@/components/site-footer';
import * as home from '@/content/homepage';
import { CGV_PUBLISHED, LEGAL, legalComplete } from '@/content/legal';

/**
 * Conditions générales d'utilisation — version bêta.
 *
 * Elles reprennent ce que le produit fait et ne fait pas (00_PRODUCT_SPEC §2,
 * AGENTS §70, §85, §86) : PLUKA prépare une course, il ne remplace ni le
 * règlement, ni les décisions de l'organisation, ni un avis médical. À faire
 * relire avant l'ouverture au public (docs/legal/RGPD_AUTO_EVALUATION.md).
 *
 * 2026-12-02 : la Communauté (0114 à 0116) et la photo de profil (0115). Les
 * règles de publication, le signalement et la modération décrivent ce que le
 * produit fait : signaler sous un message, masquer ou garder en ligne par
 * l'owner et l'admin de l'organisation ou l'équipe PLUKA, déclarant jamais
 * montré à l'organisation (03_PRIVACY_RLS §53 à §55).
 */
export function generateMetadata(): Metadata {
  return {
    title: 'Conditions d’utilisation — PLUKA',
    robots: legalComplete() ? undefined : { index: false, follow: false },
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

export default function TermsPage() {
  const email = LEGAL.privacyEmail;

  return (
    <div className="lp-shell">
      <RunnerHeader />

      <main className="lp-main lp-legal">
        <h1>Conditions générales d’utilisation</h1>
        <p className="lp-legal-meta">Version bêta · mise à jour le {day(LEGAL.updatedOn)}</p>

        <h2>Objet</h2>
        <p>
          Ces conditions encadrent l’usage de PLUKA, un service qui aide les coureurs de trail à
          préparer une course : plan de course, nutrition, préparation du matériel, assistance, et
          une communauté d’échange entre participants d’une même édition. En créant un compte, vous
          les acceptez.
        </p>
        <p>
          PLUKA est édité par {LEGAL.editorName ?? TODO} (voir les{' '}
          <Link href="/mentions-legales">mentions légales</Link>). Vos données sont traitées comme
          le décrit la <Link href="/confidentialite">politique de confidentialité</Link>.
        </p>

        <h2>Ce que PLUKA n’est pas</h2>
        <ul>
          <li>Ni un plan d’entraînement, ni un coach.</li>
          <li>
            Ni une source officielle à la place de l’organisation : le règlement, le matériel
            obligatoire, les barrières horaires et les décisions de sécurité restent ceux que
            l’organisation publie et annonce. En cas de différence, c’est l’organisation qui fait
            foi.
          </li>
          <li>
            Ni un avis médical. Les temps, les allures, les repères et les quantités proposés sont
            des estimations indicatives, que vous choisissez et ajustez vous-même.
          </li>
          <li>Ni un outil de suivi en direct pendant la course.</li>
        </ul>

        <h2>Accès</h2>
        <p>
          PLUKA s’adresse aux personnes de 15 ans et plus. Le compte est personnel : vous vous
          connectez avec votre adresse e-mail, et vous êtes responsable de son usage.
        </p>

        <h2>Offres</h2>
        <p>
          L’offre Gratuit comprend les informations officielles de la course, ses sources, ses
          alertes et son matériel obligatoire, un premier plan avec ses temps de passage et ses
          marges, la modification de votre objectif et de vos arrêts, et le partage de vos temps de
          passage. Les fonctions avancées demandent un Race Pass pour une course, un Pass Saison
          pour toutes vos courses et vos sorties, ou un Pass Édition, par lequel l’organisation vous
          offre la préparation de sa course.{' '}
          {CGV_PUBLISHED ? (
            <>
              Les achats sont régis par les <Link href="/cgv">conditions générales de vente</Link>.
            </>
          ) : (
            'Les achats seront régis par des conditions générales de vente, publiées à l’ouverture des ventes.'
          )}
        </p>
        <p>
          Pendant la bêta, aucun paiement n’est possible ; les testeurs invités ont l’accès complet
          jusqu’à la date annoncée. Les informations officielles de sécurité ne sont jamais
          réservées à un accès payant.
        </p>

        <h2>Vos contenus</h2>
        <p>
          Votre préparation vous appartient. Elle n’est jamais montrée à une organisation, même
          lorsque celle-ci vous offre l’accès. Vous pouvez à tout moment l’exporter ou la supprimer
          depuis votre profil (voir la{' '}
          <Link href="/confidentialite">politique de confidentialité</Link>).
        </p>
        <p>
          Ce que vous publiez dans la Communauté est différent : c’est fait pour être lu par
          d’autres. Les règles qui s’y appliquent sont décrites ci-dessous.
        </p>

        <h2 id="communaute">La Communauté</h2>
        <p>
          Chaque édition d’une course a sa Communauté. Ses participants y posent des questions et
          s’y répondent ; un sujet peut viser une course ou un point du parcours.
        </p>
        <ul>
          <li>
            <strong>Qui lit :</strong> les participants de l’édition, l’owner et l’admin de
            l’organisation de la course, qui la modèrent, et l’équipe PLUKA. Une Communauté n’est
            jamais publique, même quand la course l’est.
          </li>
          <li>
            <strong>Comment vous apparaissez :</strong> votre prénom et l’initiale de votre nom,
            avec votre photo de profil si vous en avez déposé une, sinon une illustration. Ni votre
            adresse e-mail, ni votre préparation n’y figurent.
          </li>
          <li>
            <strong>Ce ne sont pas des informations officielles :</strong> ce que les participants
            écrivent sont des conseils de terrain. Pour une règle, un horaire, le matériel
            obligatoire ou la sécurité, c’est l’information de l’organisation qui fait foi.
          </li>
        </ul>

        <h3>Ce que vous publiez</h3>
        <p>
          Vous êtes responsable de vos sujets et de vos réponses. Vous vous engagez à n’y publier
          que ce que vous avez le droit de publier, et en particulier rien qui soit :
        </p>
        <ul>
          <li>
            injurieux, diffamatoire, haineux, harcelant, ou contraire à la loi d’une autre façon ;
          </li>
          <li>
            une donnée personnelle d’une autre personne (adresse, téléphone, photo…) sans son accord
            ;
          </li>
          <li>
            de la publicité, de la vente ou des messages répétés sans rapport avec la course ;
          </li>
          <li>
            une information trompeuse, ou présentée comme officielle alors qu’elle ne l’est pas ;
          </li>
          <li>une atteinte aux droits d’autrui, notamment au droit d’auteur.</li>
        </ul>
        <p>
          En publiant, vous autorisez PLUKA, sans contrepartie, à héberger, reproduire et afficher
          votre contribution aux lecteurs de cette Communauté, tant qu’elle y reste en ligne. Vous
          pouvez supprimer votre sujet ou votre réponse à tout moment : il disparaît pour tous, sans
          retour. Si vous supprimez votre compte, ce que vous avez publié reste, sans votre nom ni
          votre photo, pour que les discussions restent lisibles.
        </p>
        <p>
          La Communauté d’une édition est effacée douze mois après la fin de celle-ci : sujets,
          réponses, « utile » et signalements. L’édition suivante a sa propre Communauté.
        </p>

        <h3>Signaler</h3>
        <p>
          Sous chaque message, « Signaler » permet d’indiquer un motif et, si vous le souhaitez, une
          précision. La modération voit le motif et la précision, jamais votre nom : seule l’équipe
          PLUKA peut savoir qui a signalé. Pour signaler un contenu illicite sans compte, ou sans
          être participant de l’édition, voir plus bas{' '}
          <a href="#contenu-illicite">« Signaler un contenu illicite »</a>.
        </p>

        <h3>Modération</h3>
        <p>
          L’owner et l’admin de l’organisation de la course modèrent la Communauté de leur édition,
          comme l’équipe PLUKA. Ils peuvent, signalé ou non, masquer un sujet ou une réponse qui ne
          respecte pas ces règles, le rétablir, ou le garder en ligne et classer ses signalements.
          Ils peuvent aussi ranger un sujet dans une autre catégorie quand il a été mal classé. Ces
          décisions sont prises par des personnes, jamais par un algorithme, et chacune est
          enregistrée.
        </p>
        <p>
          Un contenu masqué disparaît pour les participants. Son auteur en est prévenu par e-mail,
          avec le motif retenu et, le cas échéant, une précision de la modération ; il voit encore
          son contenu, marqué «&nbsp;Masqué par la modération&nbsp;», sans pouvoir y répondre ni le
          republier. Si vous pensez qu’un de vos contenus a été masqué à tort, écrivez à{' '}
          {email === null ? TODO : <a href={`mailto:${email}`}>{email}</a>} : la décision sera
          réexaminée. En cas de manquements graves ou répétés, PLUKA peut suspendre un compte.
        </p>

        <h2>Photo de profil</h2>
        <p>
          Elle est facultative. Choisissez une photo dont vous avez les droits, et qui ne montre pas
          d’autres personnes sans leur accord. Elle n’apparaît que là où vous écrivez dans la
          Communauté. Vous pouvez la changer ou la retirer à tout moment depuis votre profil.
        </p>

        <h2>Usage attendu</h2>
        <p>
          Vous vous engagez à ne pas détourner le service, à ne pas tenter d’accéder aux données
          d’autrui, et à ne pas publier de contenu illicite ou trompeur. PLUKA peut suspendre un
          compte qui ne respecte pas ces règles.
        </p>

        <h2 id="contenu-illicite">Signaler un contenu illicite</h2>
        <p>
          Toute personne peut nous signaler un contenu qu’elle estime illicite en écrivant à{' '}
          {email === null ? TODO : <a href={`mailto:${email}`}>{email}</a>}, avec l’adresse du
          contenu (ou, à défaut, l’édition, le titre du sujet et sa date), les raisons pour
          lesquelles il est illicite, ses nom et adresse e-mail, et la confirmation que ces
          informations sont exactes et données de bonne foi. Nous examinons chaque signalement et
          retirons sans attendre ce qui est manifestement illicite.
        </p>

        <h2>Responsabilité</h2>
        <p>
          PLUKA fait de son mieux pour un service exact et disponible, sans pouvoir le garantir,
          surtout pendant la bêta. La pratique du trail comporte des risques : vous restez seul juge
          de votre préparation, de votre état de forme et de votre sécurité, et vous suivez les
          consignes de l’organisation.
        </p>

        <h2>Évolution et fin</h2>
        <p>
          Ces conditions peuvent évoluer ; la date de mise à jour figure en haut de la page. Un
          changement important vous est annoncé à l’avance, par e-mail ou dans l’application. Vous
          pouvez supprimer votre compte à tout moment depuis votre profil, ou en écrivant à{' '}
          {email === null ? TODO : <a href={`mailto:${email}`}>{email}</a>}.
        </p>

        <h2>Droit applicable</h2>
        <p>
          Ces conditions sont soumises au droit français. En cas de litige, écrivez-nous d’abord :
          une solution amiable est recherchée. À défaut, vous pouvez saisir le tribunal compétent ;
          si vous êtes consommateur, c’est notamment celui de votre domicile.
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
