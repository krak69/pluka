import { DomainError, exportEditionParticipants, getOrganizerCourse } from '@pluka/domain';
import { NextResponse } from 'next/server';

import { sessionEventSiteContext } from '@/lib/event-site-editing';
import { participantImportContext } from '@/lib/organizer-course';
import { participantsCsv, participantsCsvFileName } from '@/lib/participant-export';
import { getSession } from '@/lib/session';

/**
 * Exporter les participants d'une édition en CSV — migration 0157,
 * 03_PRIVACY_RLS §88.
 *
 * Le fichier naît dans la réponse : rien n'est stocké, rien n'est mis en
 * cache, et la base inscrit chaque export au journal. Owner, admin ou PLUKA :
 * la base le revérifie. Les journaux ne portent que le code d'erreur (§62).
 */
const today = () => new Date().toISOString().slice(0, 10);

export async function GET(
  request: Request,
  { params }: { readonly params: Promise<{ readonly organizationId: string }> },
): Promise<NextResponse> {
  const { organizationId } = await params;
  const url = new URL(request.url);
  const session = await getSession();
  if (session === null) {
    return NextResponse.redirect(
      new URL(`/connexion?returnTo=/org/${organizationId}/participants`, request.url),
    );
  }

  const eventSlug = url.searchParams.get('evenement') ?? undefined;
  const yearParam = Number(url.searchParams.get('edition'));
  const headers = {
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
    'Content-Type': 'text/plain; charset=utf-8',
  };

  try {
    const course = await getOrganizerCourse(sessionEventSiteContext(session), {
      organizationId,
      today: today(),
      ...(eventSlug === undefined ? {} : { eventSlug }),
      ...(Number.isInteger(yearParam) && yearParam > 0 ? { year: yearParam } : {}),
    });
    const { event, edition } = course;
    if (event === null || edition === null) {
      return new NextResponse('Aucune édition à exporter.', { status: 404, headers });
    }

    const rows = await exportEditionParticipants(participantImportContext(session), {
      editionId: edition.id,
    });

    return new NextResponse(participantsCsv(rows), {
      headers: {
        ...headers,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${participantsCsvFileName(event.slug, edition.year)}"`,
      },
    });
  } catch (error) {
    if (
      error instanceof DomainError &&
      (error.code === 'forbidden' || error.code === 'not_found')
    ) {
      return new NextResponse(
        'Seuls un propriétaire ou un administrateur de l’organisation exportent les participants.',
        { status: 403, headers },
      );
    }
    console.error('export des participants en échec', {
      code: error instanceof DomainError ? error.code : 'unknown',
    });
    return new NextResponse('L’export est indisponible pour l’instant.', { status: 503, headers });
  }
}
