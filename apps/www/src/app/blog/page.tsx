import type { Metadata } from 'next';

import { ComingSoonPage, NOINDEX } from '@/components/simple-page';

export const metadata: Metadata = { title: 'Blog — PLUKA', robots: NOINDEX };

export default function BlogPage() {
  return (
    <ComingSoonPage
      title="Blog"
      lede="Des articles pour préparer une course de trail ou d’ultra-trail."
    />
  );
}
