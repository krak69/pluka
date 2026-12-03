'use client';

import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/icon';

/**
 * La photo d'un produit nutrition, pour le reconnaître d'un coup d'œil au
 * moment de le choisir. Elle vient de la fiche du catalogue, sur le site de la
 * marque : aucune adresse de page ne part avec la requête. Un produit
 * personnel, ou une photo qui ne charge plus, garde une case neutre plutôt
 * qu'une image cassée. Décorative : le nom du produit est toujours écrit à
 * côté.
 */
export function ProductPhoto({
  url,
  className,
}: {
  readonly url: string | null;
  readonly className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const image = useRef<HTMLImageElement>(null);

  // Rendue côté serveur, l'image peut échouer avant que React n'écoute `onError`.
  useEffect(() => {
    const element = image.current;
    if (element !== null && element.complete && element.naturalWidth === 0) setFailed(true);
  }, [url]);

  const shown = url !== null && !failed;
  return (
    <span
      className={['nu-photo', shown ? null : 'nu-photo-empty', className]
        .filter((part) => part !== null && part !== undefined)
        .join(' ')}
      aria-hidden="true"
    >
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={image}
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <Icon name="ForkKnife" size={16} />
      )}
    </span>
  );
}
