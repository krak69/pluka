import { createHash } from 'node:crypto';

import {
  RACE_PROPOSAL_VERSION,
  buildRaceProposalRequest,
  discoverSite,
  isAcquisitionError,
  isDiscoveryError,
  proposalPageText,
  selectProposalPages,
  verifyRaceProposal,
  type ProposalPage,
} from '@pluka/sources';

import { normalizeError } from '../errors.js';
import type { QueueMessage, WorkerPorts } from '../ports.js';

/**
 * Job `source.propose` — SOURCES_EXTRACTION §11.2, migration 0169.
 *
 * Pour une course demandée : inventaire du site (§11.1, sans IA), lecture d'au
 * plus 12 pages, proposition de l'édition à venir et de ses épreuves par l'IA,
 * puis contrôle de chaque valeur contre la page citée. Le résultat est une
 * PROPOSITION, rangée à part : rien n'est créé, rien n'est publié. Elle
 * préremplit la fiche à valider (0168), qu'un humain relit.
 *
 * L'IA ne reçoit que le nom de la course et le texte des pages publiques du
 * site — aucune donnée de coureur. Une panne ne bloque rien : la fiche à
 * valider reste remplie avec ce que le catalogue sait.
 *
 * La file `pluka_sources` est partagée : ce message se reconnaît à
 * `raceDiscoveryId`.
 */

const MAX_READS = 3;

/** La lecture de la proposition : assez pour réfléchir et rendre une vingtaine d'épreuves. */
const MAX_OUTPUT_TOKENS = 16_000;

export type RaceDiscoveryOutcome =
  | { readonly kind: 'proposed'; readonly races: number; readonly rejected: number }
  | { readonly kind: 'already_done' }
  | { readonly kind: 'retry'; readonly code: string }
  | { readonly kind: 'abandoned'; readonly code: string };

export function isRaceDiscoveryMessage(message: QueueMessage): boolean {
  return typeof message.payload.raceDiscoveryId === 'string';
}

/** Un échec qui ne guérira pas en réessayant : le message s'arrête là. */
class ProposalFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

async function readPages(ports: WorkerPorts, urls: readonly string[]): Promise<ProposalPage[]> {
  const pages: ProposalPage[] = [];
  for (const url of urls) {
    try {
      const capture = await ports.sources.fetch(url);
      const type = capture.contentType ?? '';
      if (type !== '' && !/html/i.test(type)) continue;
      // Le menu est relevé une fois, sur la première page lue (l'accueil, d'ordinaire).
      const text = proposalPageText(new TextDecoder().decode(capture.bytes), {
        menu: pages.length === 0,
      });
      if (text.trim() !== '') pages.push({ url: capture.finalUrl ?? url, text });
    } catch {
      // Une page en erreur n'arrête pas la découverte : les autres suffisent peut-être.
    }
  }
  return pages;
}

export async function handleRaceDiscoveryMessage(
  ports: WorkerPorts,
  message: QueueMessage,
): Promise<RaceDiscoveryOutcome> {
  const discoveryId = message.payload.raceDiscoveryId;
  if (typeof discoveryId !== 'string') return { kind: 'abandoned', code: 'PAYLOAD_INVALID' };

  const target = await ports.raceDiscoveries.begin(discoveryId);
  if (target === null) {
    ports.logger.info('découverte déjà faite', { discoveryId });
    return { kind: 'already_done' };
  }

  try {
    if (ports.ai === null) throw new ProposalFailure('AI_NOT_CONFIGURED');

    const { inventory } = await discoverSite(
      { read: (url) => ports.sources.fetch(url) },
      target.siteUrl,
    );
    const pages = await readPages(ports, selectProposalPages(inventory));
    if (pages.length === 0) throw new ProposalFailure('NO_PAGE_TEXT');

    const request = buildRaceProposalRequest(target.raceName, pages);
    const result = await ports.ai.provider.extractStructured({
      ...request,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    });
    const proposal = verifyRaceProposal(result.data, pages, ports.raceDiscoveries.today());

    await ports.raceDiscoveries.complete({
      discoveryId,
      proposal,
      model: result.model.model,
      promptVersion: `${RACE_PROPOSAL_VERSION}#${result.model.promptVersion.slice(0, 12)}`,
      inputHash: createHash('sha256').update(request.input, 'utf8').digest('hex'),
      pagesRead: pages.length,
    });

    ports.logger.info('proposition prête', {
      discoveryId,
      host: new URL(inventory.finalUrl).hostname,
      pagesRead: pages.length,
      races: proposal.races.length,
      rejected: proposal.rejected,
    });
    return { kind: 'proposed', races: proposal.races.length, rejected: proposal.rejected };
  } catch (error) {
    const failure = classify(error);
    const exhausted = message.readCount >= MAX_READS;

    if (failure.permanent || exhausted) {
      await ports.raceDiscoveries.fail(discoveryId, failure.code).catch(() => undefined);
      ports.logger.error('découverte en échec', { discoveryId, code: failure.code });
      return { kind: 'abandoned', code: failure.code };
    }

    ports.logger.warn('découverte à reprendre', { discoveryId, code: failure.code });
    return { kind: 'retry', code: failure.code };
  }
}

function classify(error: unknown): { readonly code: string; readonly permanent: boolean } {
  if (error instanceof ProposalFailure) return { code: error.code, permanent: true };
  if (isDiscoveryError(error)) return { code: error.code, permanent: true };
  if (isAcquisitionError(error)) return { code: error.code, permanent: error.permanent };

  const normalized = normalizeError(error);
  return { code: normalized.code, permanent: normalized.kind === 'permanent' };
}
