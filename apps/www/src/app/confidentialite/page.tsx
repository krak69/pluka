import type { Metadata } from 'next';

import { RunnerHeader } from '@/components/page-headers';
import { SiteFooter } from '@/components/site-footer';
import * as home from '@/content/homepage';
import { LEGAL, legalComplete } from '@/content/legal';

/**
 * Politique de confidentialité — docs/legal/RGPD_AUTO_EVALUATION.md.
 *
 * Elle dit ce que le produit fait réellement, et rien de plus : chaque
 * affirmation correspond à une règle du code ou de la base. Tant que l'éditeur
 * et l'adresse de contact ne sont pas renseignés (`content/legal.ts`), la page
 * n'est pas indexée.
 *
 * 2026-12-02 : photo de profil et sexe facultatif (0115, 03 §54.1), contact
 * d'urgence et son partage choisi (0101, 03 §48), lien des accompagnants
 * (0100), Communauté et modération (0114 à 0116, 03 §53 à §55), météo
 * (Open-Meteo, sans donnée personnelle).
 */
export function generateMetadata(): Metadata {
  return {
    title: 'Politique de confidentialité — PLUKA',
    description: 'Ce que PLUKA collecte, pourquoi, combien de temps, et vos droits.',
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

export default function PrivacyPage() {
  const editor = LEGAL.editorName ?? TODO;
  const email = LEGAL.privacyEmail;

  return (
    <div className="lp-shell">
      <RunnerHeader />

      <main className="lp-main lp-legal">
        <h1>Politique de confidentialité</h1>
        <p className="lp-legal-meta">Mise à jour le {day(LEGAL.updatedOn)} · service en bêta</p>

        <p>
          PLUKA aide les coureurs de trail à préparer une course : plan de course, nutrition,
          préparation, assistance. Cette page dit quelles données nous traitons, pourquoi, combien
          de temps, qui y a accès, et comment exercer vos droits.
        </p>

        <h2>Qui est responsable</h2>
        <p>
          PLUKA est édité par {editor}, à titre personnel pendant la bêta, responsable des
          traitements décrits ici. Pour toute question ou demande sur vos données :{' '}
          {email === null ? TODO : <a href={`mailto:${email}`}>{email}</a>}.
        </p>

        <h2>Ce que nous collectons</h2>
        <ul>
          <li>
            <strong>Votre compte :</strong> adresse e-mail, prénom et nom si vous les donnez.
          </li>
          <li>
            <strong>Votre photo de profil, si vous en déposez une :</strong> nous la recadrons et la
            réenregistrons avant de la conserver, ce qui en retire les métadonnées, position GPS
            comprise. Sans photo, une illustration vous représente : celle que vous choisissez, ou
            celle qui correspond au sexe que vous indiquez si vous l’indiquez. Ce sexe ne sert qu’à
            cela et n’est montré à personne.
          </li>
          <li>
            <strong>Votre profil trailer :</strong> un effort de référence ou une allure, votre
            volume habituel, votre aisance en montée et en descente.
          </li>
          <li>
            <strong>Votre préparation :</strong> les courses que vous préparez, votre objectif,
            votre plan, votre nutrition, votre matériel, votre assistance, vos sorties et vos notes.
          </li>
          <li>
            <strong>Votre bilan après course,</strong> et ce que vous nous dites de PLUKA : ce qui
            vous a le plus aidé, ce qu’il faudrait améliorer, un mot libre. L’équipe PLUKA lit ces
            réponses sans votre nom, rattachées à la course et à la date ; l’organisation ne les lit
            jamais.
          </li>
          <li>
            <strong>Votre contact d’urgence, si vous en indiquez un :</strong> son prénom, son nom,
            son téléphone et votre lien, avec l’assurance qu’il a accepté de l’être.
          </li>
          <li>
            <strong>Ce que vous publiez dans la Communauté :</strong> vos sujets, vos réponses, les
            messages que vous trouvez utiles et vos signalements.
          </li>
          <li>
            <strong>Si une organisation vous inscrit :</strong> la liste qu’elle nous transmet —
            nom, e-mail, dossard, vague, et parfois sexe, date de naissance, nationalité et indices
            de performance.
          </li>
          <li>
            <strong>Le Repère PLUKA (bêta) :</strong> les efforts et les temps que vous saisissez
            pour obtenir une plage de chrono, ou pour aider à la calibrer.
          </li>
          <li>
            <strong>Les messages</strong> envoyés depuis le site d’un événement à son organisation.
          </li>
          <li>
            <strong>Une candidature à la bêta :</strong> prénom, e-mail, ville, courses prévues,
            expérience et habitudes de préparation, et, si vous le donnez, votre numéro de téléphone
            pour le groupe WhatsApp de la bêta. Elle est faite sur un formulaire Tally, qui reçoit
            aussi la page du site d’où vous venez.
          </li>
          <li>
            <strong>Des données techniques :</strong> un journal des actions sensibles, sans adresse
            ni contenu, pour la sécurité du service.
          </li>
          <li>
            <strong>Des repères d’usage :</strong> les grandes étapes que vous franchissez dans
            l’app (course ajoutée, plan calculé, nutrition commencée, sortie créée, question posée…)
            et leur date, sans leur contenu : ni allure, ni produit, ni texte de question.
          </li>
        </ul>

        <h2>Pourquoi, et sur quelle base</h2>
        <ul>
          <li>
            <strong>Vous fournir le service</strong> (compte, préparation, Repère) : l’exécution des
            conditions d’utilisation que vous acceptez.
          </li>
          <li>
            <strong>Vous inviter de la part d’une organisation :</strong> l’organisation est
            responsable de sa liste d’inscrits et nous la traitons pour elle, comme sous-traitant.
            C’est à elle de vous en informer lors de l’inscription.
          </li>
          <li>
            <strong>Transmettre un message</strong> à une organisation : votre demande.
          </li>
          <li>
            <strong>Organiser la bêta</strong> (choisir les testeurs, leur écrire, les réunir) :
            votre candidature, que vous pouvez retirer à tout moment.
          </li>
          <li>
            <strong>Montrer votre contact d’urgence à l’organisation</strong> de votre course :
            votre consentement, que vous retirez en décochant la case.
          </li>
          <li>
            <strong>Modérer la Communauté</strong> (signalements, masquage) et{' '}
            <strong>vous prévenir par e-mail</strong> quand un de vos contenus est masqué, avec le
            motif : notre intérêt légitime, et nos obligations d’hébergeur de contenus.
          </li>
          <li>
            <strong>Sécuriser le service</strong> (journal) : notre intérêt légitime.
          </li>
          <li>
            <strong>Améliorer PLUKA et vous aider pendant la bêta</strong> (repères d’usage) : notre
            intérêt légitime. L’équipe en lit surtout des totaux ; pour un testeur de la bêta, elle
            peut voir où il en est afin de répondre à ses questions. Chaque consultation de ce genre
            est enregistrée.
          </li>
        </ul>
        <p>Nous ne vendons aucune donnée, et PLUKA n’affiche aucune publicité.</p>

        <h2>Ce que voit une organisation</h2>
        <p>
          Une organisation voit sa liste d’inscrits, l’état de chaque invitation, et des chiffres
          d’ensemble calculés sur au moins dix participants. Elle ne voit jamais votre plan, votre
          nutrition, votre assistance, vos sorties ni vos notes, même lorsqu’elle vous offre l’accès
          à PLUKA.
        </p>
        <p>Deux exceptions, et seulement pour l’owner et l’admin de l’organisation :</p>
        <ul>
          <li>
            <strong>La Communauté de l’édition :</strong> ils lisent ce qui y est publié, pour la
            modérer. Ils voient le motif d’un signalement, jamais qui l’a fait.
          </li>
          <li>
            <strong>Votre contact d’urgence, si vous cochez la case qui l’autorise :</strong> un
            contact à la fois, sur demande, en cas d’urgence liée à cette course. Il n’apparaît ni
            dans leur liste ni dans leurs exports, et chaque consultation est enregistrée.
          </li>
        </ul>

        <h2>Ce que voient d’autres personnes</h2>
        <ul>
          <li>
            <strong>Dans la Communauté,</strong> les participants de l’édition voient ce que vous
            publiez, signé de votre prénom et de l’initiale de votre nom, avec votre photo ou votre
            illustration. Votre photo n’apparaît que là où vous avez écrit. Un retour après-course
            que vous publiez se lit aussi aux éditions suivantes de la même épreuve, avec ou sans
            votre prénom, comme vous l’avez choisi.
          </li>
          <li>
            <strong>Vos accompagnants :</strong> si vous créez pour l’un d’eux un lien privé depuis
            l’Assistance, il voit sans compte ce qui le concerne — les points où il vous attend, vos
            heures de passage prévues, ce que vous lui demandez d’apporter —, jamais votre plan
            complet ni votre objectif. Le lien expire trois jours après la course, et vous pouvez le
            couper à tout moment.
          </li>
        </ul>

        <h2>Les invitations</h2>
        <p>
          Si une organisation nous transmet votre adresse, vous recevez une invitation à son nom.
          Elle dit d’où vient votre adresse et contient un lien pour refuser d’être contacté. Si
          vous refusez, l’invitation est annulée et cette organisation ne peut plus vous la
          renvoyer.
        </p>

        <h2>Qui d’autre traite vos données</h2>
        <p>Nous faisons appel à des prestataires, qui n’agissent que sur nos instructions :</p>
        <ul>
          <li>Supabase : base de données, authentification et stockage des fichiers ;</li>
          <li>Vercel : hébergement de l’application et du site ;</li>
          <li>
            Resend : envoi des e-mails (connexion, invitations, avis sur une course, avis de
            modération, demandes de présentation des organisateurs, messages du formulaire de
            contact, retours bêta envoyés depuis l’app) ;
          </li>
          <li>Tally : formulaire de candidature à la bêta ;</li>
          <li>
            WhatsApp (Meta) : groupe des bêta-testeurs, seulement si vous donnez votre numéro ;
          </li>
          <li>
            Anthropic : lecture des documents officiels des courses (règlements, guides). Aucune
            donnée de votre préparation ne lui est envoyée.
          </li>
          <li>
            Open-Meteo : prévisions météo aux points d’un parcours. Il ne reçoit que leurs
            coordonnées et leur altitude, rien qui vous identifie.
          </li>
        </ul>
        <p>
          Tally est établi en Belgique. Les autres prestataires sont établis aux États-Unis. Resend
          et Vercel déclarent être certifiés au Data Privacy Framework UE–États-Unis ; Supabase
          encadre ses transferts par les clauses contractuelles types de la Commission européenne.
          Anthropic ne reçoit que des documents publics des courses.
        </p>

        <h2>Combien de temps</h2>
        <ul>
          <li>
            Votre compte et votre préparation : tant que votre compte est actif. Après bientôt 3 ans
            sans connexion, un e-mail vous prévient ; sans connexion dans les 30 jours qui suivent,
            ils sont supprimés.
          </li>
          <li>
            Une liste d’inscrits transmise par une organisation : jusqu’à 12 mois après l’édition.
          </li>
          <li>Le journal de sécurité : 1 an.</li>
          <li>
            Les repères d’usage : 1 an. À la fermeture de votre compte, ils ne sont plus rattachés à
            vous.
          </li>
          <li>
            Un refus d’être contacté : tant que l’organisation existe, pour qu’elle ne puisse pas
            vous recontacter.
          </li>
          <li>Un message envoyé à une organisation : effacé dès qu’il lui est transmis.</li>
          <li>
            Une demande de présentation ou un message envoyé depuis le site (page organisateurs,
            page Contact), ou un retour bêta envoyé depuis l’app : effacé de PLUKA dès qu’il nous
            est transmis par e-mail.
          </li>
          <li>
            Une candidature à la bêta : jusqu’à la fin de la bêta, et au plus 12 mois après son
            envoi ; vous pouvez la faire supprimer avant en nous écrivant.
          </li>
          <li>
            Votre photo de profil : effacée dès que vous la retirez ou la remplacez, et dès que vous
            fermez votre compte.
          </li>
          <li>
            Vos contributions à la Communauté : tant qu’elles sont en ligne, et au plus 12 mois
            après la fin de l’édition, quand toute sa Communauté est effacée — signalements et avis
            de modération compris. Supprimées par vous, elles disparaissent pour tous ; à la
            fermeture de votre compte, elles restent sans votre nom ni votre photo jusqu’à cette
            échéance. Un retour après-course que vous publiez fait exception : il reste lisible des
            participants des éditions suivantes jusqu’à ce que vous le retiriez, ou que vous
            supprimiez votre bilan ou votre compte ; les réponses qu’il a reçues suivent la règle
            des 12 mois.
          </li>
          <li>
            Votre contact d’urgence : avec la course à laquelle il est rattaché, et vous pouvez le
            retirer à tout moment.
          </li>
        </ul>

        <h2>Vos droits</h2>
        <p>
          Vous pouvez accéder à vos données, les corriger, les faire effacer, vous opposer à un
          traitement, en demander la limitation ou les recevoir dans un format lisible. Écrivez-nous
          à {email === null ? TODO : <a href={`mailto:${email}`}>{email}</a>} : nous répondons sous
          un mois.
        </p>
        <p>
          Depuis votre profil, dans l’application, vous pouvez aussi télécharger toutes vos données
          et supprimer votre compte. La suppression ferme le compte tout de suite ; les données sont
          effacées 30 jours plus tard, et vous reconnecter d’ici là l’annule. Votre photo de profil,
          elle, est retirée tout de suite. Une course venue d’une organisation lui reste, sans votre
          préparation, jusqu’à la fin de sa durée de conservation ; ce que vous avez publié dans la
          communauté reste, sans votre nom.
        </p>
        <p>
          Si vous estimez que vos droits ne sont pas respectés, vous pouvez saisir la CNIL
          (cnil.fr).
        </p>

        <h2>Âge</h2>
        <p>PLUKA s’adresse aux personnes de 15 ans et plus.</p>

        <h2>Cookies</h2>
        <p>
          PLUKA n’utilise que les cookies nécessaires à votre connexion. Aucun cookie de mesure
          d’audience ni de publicité.
        </p>
        <p>
          Le site public mesure sa fréquentation avec Umami, un outil sans cookie ni identifiant
          persistant : seules des statistiques agrégées sont conservées (pages vues, site d’origine,
          type d’appareil, pays). L’application, une fois connecté, n’envoie rien à cet outil.
        </p>

        <h2>Sécurité</h2>
        <p>
          L’accès aux données est fermé par défaut et vérifié par la base elle-même pour chaque
          demande. Les liens d’invitation sont personnels, et seule leur empreinte est conservée.
          Les données importées les plus sensibles sont rangées à part, hors de portée des
          organisations.
        </p>

        <h2>Modifications</h2>
        <p>
          Cette politique peut évoluer avec le service. La date de mise à jour figure en haut de la
          page.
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
