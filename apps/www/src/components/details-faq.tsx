import type { FaqEntry } from '@/components/faq-list';

/**
 * Questions fréquentes repliables, sans JavaScript : les réponses sont dans le
 * HTML même fermées (brief SEO du 2026-12-22, §5). Le rendu reprend la FAQ de
 * la homepage ; le signe + / − est dessiné en CSS (`product-pages.css`).
 */
export function DetailsFaq({ entries }: { readonly entries: readonly FaqEntry[] }) {
  return (
    <div className="lp-faq">
      {entries.map((entry) => (
        <details key={entry.q} className="lp-faq-item pp-faq-item">
          <summary className="pp-faq-summary">
            <span className="lp-faq-q">{entry.q}</span>
            <span className="pp-faq-sign" aria-hidden="true" />
          </summary>
          <p className="lp-faq-a">{entry.a}</p>
        </details>
      ))}
    </div>
  );
}
