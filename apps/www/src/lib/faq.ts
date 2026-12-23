import type { FaqEntry } from '@/components/faq-list';

const normalized = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * Les entrées de `faq` dont la question est dans `questions`, dans cet ordre.
 * Les espaces sont comparés sans distinguer l'espace insécable. Une question
 * introuvable lève une erreur : le build échoue plutôt que de publier une FAQ
 * amputée sans le dire.
 */
export function pickFaq(
  faq: readonly FaqEntry[],
  questions: readonly string[],
): readonly FaqEntry[] {
  return questions.map((question) => {
    const entry = faq.find((item) => normalized(item.q) === normalized(question));
    if (entry === undefined) throw new Error(`Question absente de la FAQ : ${question}`);
    return entry;
  });
}
