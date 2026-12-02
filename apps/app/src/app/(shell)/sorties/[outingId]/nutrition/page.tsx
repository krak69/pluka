import { NotWired } from '@/components/not-wired';

/** Sortie · Nutrition — 00_PRODUCT_SPEC §19.3. La prochaine tranche de « Mes sorties ». */
export const metadata = { title: 'Nutrition · Sortie' };

export default function OutingNutritionPage() {
  return (
    <NotWired
      area="Nutrition de la sortie"
      purpose="Le même moteur Nutrition que pour une course, dans une interface plus légère : tes cibles, tes prises le long de la sortie, ce que tu emportes."
      detail="La sortie, sa trace et ses heures de passage sont prêtes ; la Nutrition s’y branchera."
    />
  );
}
