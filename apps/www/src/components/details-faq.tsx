import type { FaqEntry } from '@/components/faq-list';

/**
 * Questions fréquentes repliables, sans JavaScript : les réponses sont dans le
 * HTML même fermées (brief SEO du 2026-12-22, §5). Même rendu que la FAQ des
 * pages de course.
 */
export function DetailsFaq({ entries }: { readonly entries: readonly FaqEntry[] }) {
  return (
    <div className="rp-faq">
      {entries.map((entry) => (
        <details key={entry.q} className="rp-faq-item">
          <summary className="rp-faq-q">{entry.q}</summary>
          <p className="rp-faq-a">{entry.a}</p>
        </details>
      ))}
    </div>
  );
}
