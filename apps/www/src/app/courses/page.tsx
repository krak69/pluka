import type { Metadata } from 'next';

import { ComingSoonPage, NOINDEX } from '@/components/simple-page';

export const metadata: Metadata = { title: 'Courses — PLUKA', robots: NOINDEX };

export default function CoursesPage() {
  return (
    <ComingSoonPage
      title="Courses"
      lede="Les courses de trail que PLUKA connaît, avec leurs informations officielles."
    />
  );
}
