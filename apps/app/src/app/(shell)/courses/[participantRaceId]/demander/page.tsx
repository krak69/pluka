import { AskView } from '@/components/ask-view';
import { requireSession } from '@/lib/session';

/**
 * Demander à PLUKA — 05_ROUTES_FLOWS §12.7, tranché le 2026-12-07 : une
 * adresse par course, `/courses/{id}/demander`, ouverte en tiroir depuis
 * l'application (route interceptée) et en page entière quand on y arrive
 * directement. Une conversation se reprend par `?conversation=`.
 */

export const metadata = { title: 'Demander à PLUKA' };

export default async function AskPage({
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
    <AskView
      session={session}
      participantRaceId={participantRaceId}
      conversationId={conversation ?? null}
      fresh={nouvelle === '1'}
      inDrawer={false}
    />
  );
}
