'use client';

import { Icon } from '@/components/icon';

/**
 * Imprimer, ou « Enregistrer au format PDF » dans la boîte d'impression du
 * navigateur : le PDF se fait chez le coureur, rien n'est stocké chez PLUKA.
 */
export function RacePackPrintButton() {
  return (
    <button
      type="button"
      className="pk-btn pk-button-primary rk-print-button"
      onClick={() => window.print()}
    >
      <Icon name="Printer" size={18} />
      Imprimer ou enregistrer en PDF
    </button>
  );
}
