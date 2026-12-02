import { NotWired } from '@/components/not-wired';

/** Sortie · Matériel — 02_DATA_MODEL §14.3. La checklist légère d'une sortie. */
export const metadata = { title: 'Matériel · Sortie' };

export default function OutingEquipmentPage() {
  return (
    <NotWired
      area="Matériel de la sortie"
      purpose="Une checklist légère pour ne rien oublier, reprise de ton matériel."
      detail="La table existe ; la checklist d’une sortie n’est pas encore branchée."
    />
  );
}
