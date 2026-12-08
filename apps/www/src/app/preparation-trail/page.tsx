import type { Metadata } from 'next';

import { ComingSoonPage, NOINDEX } from '@/components/simple-page';

export const metadata: Metadata = { title: 'Préparation trail — PLUKA', robots: NOINDEX };

export default function TrailPreparationPage() {
  return (
    <ComingSoonPage
      title="Préparation trail"
      lede="Plan de course, nutrition, matériel, assistance : les repères pour préparer une course."
    />
  );
}
