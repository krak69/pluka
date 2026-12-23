import { Icon } from '@/components/icon';
import { demoNote, plan } from '@/content/homepage';

const TIMELINE_TONE = {
  plain: 'lp-tl-row',
  glacier: 'lp-tl-row lp-tl-row-glacier',
  warning: 'lp-tl-row lp-tl-row-warning',
} as const;

/**
 * La frise du plan de la course fictive : la homepage (`#produit`) et
 * l'en-tête de `/plan-de-course` montrent le même exemple.
 */
export function PlanTimeline() {
  return (
    <figure className="lp-mock">
      <div className="lp-mock-bar">
        <span className="pk-label">Mon plan</span>
        <span className="lp-mock-bar-value">{plan.timelineTitle}</span>
        <span className="lp-mock-bar-meta">{plan.timelineMeta}</span>
      </div>
      <ol className="lp-tl">
        {plan.timeline.map((step) => (
          <li key={step.name} className={TIMELINE_TONE[step.tone]}>
            <Icon
              name={step.icon}
              size={18}
              className={step.tone === 'warning' ? 'lp-ico-dawn' : 'lp-ico-forest'}
            />
            <span className="lp-row-main">
              <span className="lp-row-label">{step.name}</span>
              <span className="lp-row-meta">{step.meta}</span>
            </span>
            <span className="lp-mono-value">{step.eta}</span>
          </li>
        ))}
      </ol>
      <ul className="lp-chips lp-mock-chips">
        {plan.chips.map((chip) => (
          <li key={chip} className="lp-chip">
            {chip}
          </li>
        ))}
      </ul>
      <figcaption className="lp-mock-caption">{demoNote}</figcaption>
    </figure>
  );
}
