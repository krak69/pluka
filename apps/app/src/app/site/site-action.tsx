import Link from 'next/link';

import type { SiteAction } from '@/app/site/moment';
import { Icon } from '@/components/icon';

/**
 * Un bouton ou un lien d'action du site. Un lien externe s'ouvre dans un
 * nouvel onglet et le dit, à l'œil (flèche) comme au lecteur d'écran.
 */
export function SiteActionLink({
  action,
  className,
}: {
  readonly action: SiteAction;
  readonly className: string;
}) {
  const label = (
    <>
      {action.label}
      {action.description === null ? null : (
        <span className="es-visually-hidden"> ({action.description})</span>
      )}
      <Icon name={action.external ? 'ArrowUpRight' : 'ArrowRight'} size={18} />
    </>
  );

  if (action.external) {
    return (
      <a href={action.href} className={className} rel="noopener" target="_blank">
        {label}
      </a>
    );
  }
  return (
    <Link href={action.href} className={className}>
      {label}
    </Link>
  );
}
