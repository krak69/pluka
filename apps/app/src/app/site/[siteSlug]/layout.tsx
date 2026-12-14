import { Logo, TRUST_LEVEL_LABELS } from '@pluka/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';

import { HEADING_STYLE, siteFontVariables } from '@/app/site/fonts';
import { editionDateRange, safeHttpUrl } from '@/app/site/format';
import { SITE_PROGRAM_VISIBLE } from '@/app/site/program';
import { SiteActionLink } from '@/app/site/site-action';
import { momentOf } from '@/app/site/site-moment';
import { Icon, type IconName } from '@/components/icon';
import { SiteNav, type SiteNavLink } from '@/components/site-nav';
import { loadEventSite, siteAssetUrl, siteTheme } from '@/lib/event-site';
import { loadPracticalGuide } from '@/lib/event-site-practical';

import '@/app/site/site.css';

/**
 * Le site d'un événement — EVENT_SITE §3, §4, §9 ; gabarit « Site de course »
 * du 2026-12-14.
 *
 * Servi par l'app sur `{slug}.pluka.run`, que le proxy réécrit ici. Le gabarit
 * porte l'identité de l'événement — logo, accent, police de titres — et rien
 * d'autre : les blocs fonctionnels gardent la grammaire PLUKA
 * (06_DESIGN_SYSTEM §96). L'en-tête est clair pour tous les sites : la
 * plupart des logos sont sombres sur fond transparent.
 */

type Params = { readonly siteSlug: string };

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<Params>;
}): Promise<Metadata> {
  const site = await loadEventSite((await params).siteSlug);
  const year = site.edition === null ? '' : ` ${String(site.edition.year)}`;

  return {
    // `absolute` : le gabarit « — PLUKA » de l'app ne s'applique pas au site
    // d'un événement, qui porte son propre nom (§1).
    title: { absolute: `${site.event.name}${year}`, template: `%s — ${site.event.name}` },
    description: site.event.description ?? undefined,
    // Un site en ligne est fait pour être trouvé (§7.3) ; l'app reste `noindex`.
    robots: { index: true, follow: true },
  };
}

const SOCIAL_ICONS: Readonly<Record<string, IconName>> = {
  Instagram: 'InstagramLogo',
  Facebook: 'FacebookLogo',
  Strava: 'SneakerMove',
};

export default async function SiteLayout({
  children,
  params,
}: {
  readonly children: ReactNode;
  readonly params: Promise<Params>;
}) {
  const { siteSlug } = await params;
  const site = await loadEventSite(siteSlug);
  const guide = await loadPracticalGuide(siteSlug);
  const theme = siteTheme(site);
  const heading = HEADING_STYLE[theme.headingFont];
  const logo = siteAssetUrl(site.appearance.logoPath);
  const moment = momentOf(site, guide.length > 0)?.moment ?? null;
  const place = site.venue ?? site.event.city;
  // Le dernier avis important ou critique reste visible sur toutes les pages
  // (EVENT_SITE §3.5 : une information de sécurité n'est jamais cachée).
  const pinned = site.notices.find((notice) => notice.severity !== 'info') ?? null;

  const socials = [
    { href: safeHttpUrl(site.links.instagram), label: 'Instagram' },
    { href: safeHttpUrl(site.links.facebook), label: 'Facebook' },
    { href: safeHttpUrl(site.links.strava), label: 'Strava' },
  ].flatMap(({ href, label }) => (href === null ? [] : [{ href, label }]));
  const usefulLinks = [
    { href: safeHttpUrl(site.links.results), label: 'Résultats' },
    { href: safeHttpUrl(site.links.live), label: 'Suivi en direct' },
    { href: safeHttpUrl(site.links.newsletter), label: 'Newsletter' },
  ].flatMap(({ href, label }) => (href === null ? [] : [{ href, label }]));
  // Un fichier se télécharge par la route du site, qui signe l'adresse ; un
  // lien externe s'ouvre tel quel, s'il est http(s).
  const documents = site.documents.flatMap((document) => {
    if (document.hasFile)
      return [
        {
          id: document.id,
          title: document.title,
          href: `/documents/${document.id}`,
          external: false,
        },
      ];
    const url = safeHttpUrl(document.url);
    return url === null
      ? []
      : [{ id: document.id, title: document.title, href: url, external: true }];
  });
  const hasVolunteers = site.volunteers !== null || safeHttpUrl(site.links.volunteers) !== null;

  const nav: SiteNavLink[] = [
    ...(site.races.length === 0
      ? []
      : [{ href: '/#epreuves', label: site.races.length === 1 ? 'L’épreuve' : 'Épreuves' }]),
    ...(!SITE_PROGRAM_VISIBLE || site.program.length === 0
      ? []
      : [{ href: '/programme', label: 'Programme' }]),
    ...(guide.length === 0 ? [] : [{ href: '/infos-pratiques', label: 'Infos pratiques' }]),
    ...(site.gallery.length === 0 && site.video === null
      ? []
      : [{ href: '/galerie', label: 'Galerie' }]),
    ...(hasVolunteers ? [{ href: '/#benevoles', label: 'Bénévoles' }] : []),
    ...(site.hasContact ? [{ href: '/#contact', label: 'Contact' }] : []),
  ];

  const style = {
    '--site-accent': theme.accent,
    '--site-accent-ink': theme.accentInk,
    '--site-heading': heading.family,
    '--site-heading-case': heading.uppercase ? 'uppercase' : 'none',
  } as CSSProperties;

  return (
    <div className={`es-site ${siteFontVariables}`} style={style}>
      <a className="es-skip" href="#contenu">
        Aller au contenu
      </a>
      <div className="es-acc" aria-hidden="true" />
      <header className="es-hd">
        <div className="es-wrap es-hd-in">
          <Link href="/" className="es-hd-id" aria-label={`${site.event.name} — accueil`}>
            {logo === null ? null : (
              // Une image déposée par l'organisation, servie par le stockage
              // public : pas d'optimisation Next, qui exigerait de déclarer
              // chaque domaine d'origine.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="es-logo" />
            )}
            <span className="es-hd-name">{site.event.name}</span>
          </Link>
          <SiteNav links={nav} />
          {moment?.cta == null ? null : (
            <SiteActionLink action={moment.cta} className="es-btn es-btn-pri es-hd-cta" />
          )}
        </div>
      </header>

      {pinned === null ? null : (
        <div className="es-avb es-on-dark" role="region" aria-label="Avis de l’organisation">
          <div className="es-wrap es-avb-in">
            <Icon name="Megaphone" size={21} />
            <p>
              <span className="es-avb-ty">
                {TRUST_LEVEL_LABELS[pinned.trustLevel]} ·{' '}
                {new Intl.DateTimeFormat('fr-FR', {
                  day: 'numeric',
                  month: 'long',
                  timeZone: 'Europe/Paris',
                }).format(new Date(pinned.publishedAt))}
              </span>
              <span className="es-avb-tt">{pinned.title}</span>
            </p>
            <Link href="/#avis" className="es-lnk es-avb-go">
              Lire l’avis complet
              <Icon name="ArrowDown" size={17} />
            </Link>
          </div>
        </div>
      )}

      <main id="contenu">{children}</main>

      <footer className="es-ft es-on-dark">
        <div className="es-wrap es-ft-in">
          <div>
            <p className="es-ft-on">
              <span className="es-acc-sq" aria-hidden="true" />
              {site.event.name}
            </p>
            {site.edition === null ? null : (
              <p className="es-ft-od">
                {editionDateRange(site.edition.startDate, site.edition.endDate)}
                {place === null ? '' : ` · ${place}`}
              </p>
            )}
          </div>
          {!site.hasContact && socials.length === 0 && usefulLinks.length === 0 ? null : (
            <div>
              <p className="es-lbl es-ft-h">Contact et liens</p>
              <ul className="es-ft-l">
                {site.hasContact ? (
                  <li>
                    <Link href="/#contact">
                      <Icon name="EnvelopeSimple" size={19} />
                      Écrire à l’organisation
                    </Link>
                  </li>
                ) : null}
                {socials.map((social) => (
                  <li key={social.label}>
                    <a href={social.href} rel="noopener" target="_blank">
                      <Icon name={SOCIAL_ICONS[social.label] ?? 'LinkSimple'} size={19} />
                      {social.label}
                    </a>
                  </li>
                ))}
                {usefulLinks.map((link) => (
                  <li key={link.label}>
                    <a href={link.href} rel="noopener" target="_blank">
                      <Icon name="ArrowUpRight" size={19} />
                      {link.label}
                      <span className="es-visually-hidden"> (nouvel onglet)</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {documents.length === 0 ? null : (
            <div id="documents">
              <p className="es-lbl es-ft-h">Documents</p>
              <ul className="es-ft-l">
                {documents.map((document) =>
                  document.external ? (
                    <li key={document.id}>
                      <a href={document.href} rel="noopener" target="_blank">
                        <Icon name="FileText" size={19} />
                        {document.title}
                        <span className="es-visually-hidden"> (nouvel onglet)</span>
                      </a>
                    </li>
                  ) : (
                    <li key={document.id}>
                      <a href={document.href}>
                        <Icon name="FilePdf" size={19} />
                        {document.title}
                      </a>
                    </li>
                  ),
                )}
              </ul>
            </div>
          )}
        </div>
        <div className="es-wrap es-ft-sig">
          <span className="es-ft-up">
            {site.event.name}
            {site.edition === null ? '' : ` · édition ${String(site.edition.year)}`}
          </span>
          <a href="https://pluka.run" className="es-ft-by">
            Site propulsé par
            <Logo tone="inverse" height={23} />
          </a>
        </div>
      </footer>
    </div>
  );
}
