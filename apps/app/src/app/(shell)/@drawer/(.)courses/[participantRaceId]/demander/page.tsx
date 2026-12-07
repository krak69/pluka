import { AskView } from '@/components/ask-view';
import { SideDrawer } from '@/components/side-drawer';
import { requireSession } from '@/lib/session';

/**
 * Demander à PLUKA ouvert depuis l'application : le tiroir par-dessus l'écran
 * en cours (prototype, `askOpen`). L'adresse reste celle de la page ; ouverte
 * directement ou rechargée, c'est la page entière qui s'affiche.
 */
export default async function AskDrawer({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly participantRaceId: string }>;
  readonly searchParams: Promise<{ readonly conversation?: string; readonly nouvelle?: string }>;
}) {
  const { participantRaceId } = await params;
  const { conversation, nouvelle } = await searchParams;
  const session = await requireSession(`/courses/${participantRaceId}/demander`);
  return (
    <SideDrawer labelledBy="ak-title">
      <AskView
        session={session}
        participantRaceId={participantRaceId}
        conversationId={conversation ?? null}
        fresh={nouvelle === '1'}
        inDrawer
      />
    </SideDrawer>
  );
}
