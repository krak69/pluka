import { Icon } from '@/components/icon';
import { betaSignupUrl, pricing } from '@/content/homepage';

/**
 * Les trois offres coureur — même rendu sur la homepage et sur `/tarifs`.
 * Les montants viennent de `content/offers.ts` par `pricing.plans`.
 *
 * `placement` préfixe le `utm_content` de chaque bouton : on sait ainsi depuis
 * quelle page et quelle offre l'inscription à la bêta a été faite.
 */
export function PricingCards({ placement }: { readonly placement: string }) {
  return (
    <div className="lp-grid-3 lp-pricing">
      {pricing.plans.map((plan) => (
        <article
          key={plan.name}
          className={plan.featured ? 'lp-price lp-price-featured' : 'lp-price'}
        >
          <div className="lp-price-head">
            <h3 className="lp-h3">{plan.name}</h3>
            {plan.tag === null ? null : <span className="lp-price-tag">{plan.tag}</span>}
          </div>
          <p className="lp-price-amount">
            {plan.price}
            {plan.unit === '' ? null : <span className="lp-price-unit">{plan.unit}</span>}
          </p>
          {plan.alt === null ? null : <p className="lp-price-unit">{plan.alt}</p>}
          {plan.aside === null ? null : <p className="lp-price-unit">{plan.aside}</p>}
          <p className="lp-price-sub">{plan.sub}</p>
          <ul className="lp-checks lp-checks-tight">
            {plan.lines.map((line) => (
              <li key={line}>
                <Icon name="Check" size={16} className="lp-ico-forest" />
                {line}
              </li>
            ))}
          </ul>
          <a
            className={
              plan.featured
                ? 'pk-btn pk-button-primary lp-btn-block'
                : 'pk-btn pk-button-secondary lp-btn-block'
            }
            href={betaSignupUrl(
              `${placement}_${plan.name
                .toLowerCase()
                .replace('+', '_plus')
                .replace(/[^a-z0-9]+/g, '_')}`,
            )}
          >
            {plan.cta}
          </a>
        </article>
      ))}
    </div>
  );
}
