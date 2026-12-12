import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { EmailProvider } from '@pluka/contracts';

/**
 * Le fournisseur « capture » des tests de bout en bout : rien ne part, chaque
 * email est écrit dans un fichier JSON du dossier donné, où le test lit le
 * lien qu'il contient (une invitation n'a son jeton que dans l'email).
 *
 * Jamais en production : `createEmail` ne le construit pas quand
 * `NODE_ENV=production`.
 */
export function createCaptureProvider(directory: string): EmailProvider {
  mkdirSync(directory, { recursive: true });

  return {
    name: 'capture',
    send(message) {
      const acceptedAt = new Date().toISOString();
      const id = randomUUID();
      writeFileSync(
        join(directory, `${acceptedAt.replace(/[:.]/g, '-')}-${id}.json`),
        JSON.stringify(
          {
            to: message.to.map((recipient) => recipient.address),
            subject: message.subject,
            textBody: message.textBody,
            idempotencyKey: message.idempotencyKey,
            acceptedAt,
          },
          null,
          2,
        ),
      );
      return Promise.resolve({ providerMessageId: id, acceptedAt });
    },
  };
}
