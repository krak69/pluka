import Link from 'next/link';

import { AdminPageHeader } from '@/components/admin-page';
import { adminGuidesContext, redirectOnReadError } from '@/lib/admin';
import { listGuides } from '@pluka/domain';
import { publicEnv } from '@/lib/env';
import { requireSession } from '@/lib/session';

import { EMPTY_GUIDE, GuideForm } from '../guide-form';

/** Nouveau guide (0178) : il naît en brouillon, invisible du site. */
export const metadata = { title: 'Nouveau guide' };

export default async function NewGuidePage() {
  // La lecture sert de garde d'entrée : un compte hors administration est renvoyé.
  await listGuides(adminGuidesContext(await requireSession('/guides/nouveau'))).catch(
    redirectOnReadError,
  );

  return (
    <main className="ad-page ad-org gd-page">
      <Link href="/guides" className="pk-link">
        Guides
      </Link>
      <AdminPageHeader
        title="Nouveau guide"
        lede="Il reste en brouillon, invisible du site, jusqu’à ce que vous le publiiez."
      />
      <GuideForm guide={EMPTY_GUIDE} siteUrl={publicEnv().NEXT_PUBLIC_SITE_URL} />
    </main>
  );
}
