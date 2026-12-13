/**
 * En-tête de section : micro-label, titre, chapeau — la même trame sur les
 * deux pages. `onDark` passe le micro-label en Lichen sur les bandes sombres.
 */
export function SectionHead({
  id,
  eyebrow,
  title,
  lede,
  onDark = false,
}: {
  readonly id?: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly lede?: string;
  readonly onDark?: boolean;
}) {
  return (
    <div className="lp-head">
      <p className={onDark ? 'pk-label lp-label-lichen' : 'pk-label lp-label-forest'}>{eyebrow}</p>
      <h2 id={id} className="lp-h2">
        {title}
      </h2>
      {lede === undefined ? null : <p className="lp-lede">{lede}</p>}
    </div>
  );
}
