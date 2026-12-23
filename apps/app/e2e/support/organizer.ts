import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  createParticipantInvitationRepositories,
  createRaceIntelligenceRepositories,
  participantImportRepository,
} from '@pluka/db';
import { createServerClient } from '@pluka/db/server';
import {
  commitParticipantImport,
  createParticipantImport,
  sendParticipantInvitations,
  setEditionParticipantsIncluded,
  setRaceIntelligencePilot,
  validateParticipantImport,
} from '@pluka/domain';

import { EMAIL_DIR, readStackEnv } from './env';
import { serviceClient } from './runner';
import { createUser, PASSWORD } from './world';

/**
 * Les gestes de l'organisateur, par ses cas d'usage et sous sa session : la
 * base revérifie son rôle à chaque appel, comme depuis l'espace organisateur.
 */
export async function organizerClient(email: string) {
  const stack = readStackEnv();
  const anonymous = createServerClient({ url: stack.apiUrl, publishableKey: stack.anonKey });
  const { data } = await anonymous.auth.signInWithPassword({ email, password: PASSWORD });
  const accessToken = data.session?.access_token;
  const userId = data.user?.id;
  if (accessToken === undefined || userId === undefined) {
    throw new Error(`connexion de ${email} impossible`);
  }
  return {
    client: createServerClient({ url: stack.apiUrl, publishableKey: stack.anonKey, accessToken }),
    userId,
  };
}

const ADMIN_EMAIL = 'admin@e2e.pluka.test';

/**
 * L'administration PLUKA : le Pass Édition aux inscrits d'une édition est un
 * accord commercial que seule elle enregistre. Le compte est créé une fois.
 */
export async function plukaAdminClient() {
  const { data } = await serviceClient().from('users').select('id').eq('email', ADMIN_EMAIL);
  if ((data ?? []).length === 0) {
    const userId = await createUser(serviceClient(), ADMIN_EMAIL);
    const { error } = await serviceClient()
      .from('users')
      .update({ platform_role: 'pluka_admin' })
      .eq('id', userId);
    if (error !== null) throw new Error(`admin PLUKA : ${error.message}`);
  }
  return organizerClient(ADMIN_EMAIL);
}

/** L'admin PLUKA fait de cette organisation un pilote de Race Intelligence. */
export async function enableRaceIntelligencePilot(organizationId: string): Promise<void> {
  const admin = await plukaAdminClient();
  await setRaceIntelligencePilot(
    {
      repositories: createRaceIntelligenceRepositories({ client: admin.client }),
      actor: { userId: admin.userId },
    },
    { organizationId, enabled: true },
  );
}

/** Le conteneur Postgres de la pile e2e (projet `pluka-e2e` de `stack.mjs`). */
const DB_CONTAINER = 'supabase_db_pluka-e2e';

/**
 * Une demande de calcul Race Intelligence attend le prochain créneau de dix
 * minutes (0132, `available_at`). Le test avance ce créneau, comme on avance
 * une horloge : la demande devient disponible tout de suite, et le vrai worker
 * la traite. Le schéma `private` n'est pas exposé par l'API : `psql`, dans le
 * conteneur de la pile.
 */
export function releaseRaceIntelligenceRequests(raceId: string): void {
  if (!/^[0-9a-f-]{36}$/.test(raceId)) throw new Error('identifiant d’épreuve invalide');
  execFileSync('docker', [
    'exec',
    DB_CONTAINER,
    'psql',
    '-U',
    'postgres',
    '-d',
    'postgres',
    '-c',
    `update private.outbox_events set available_at = now()
       where event_type = 'race-intelligence.compute' and status = 'pending'
         and aggregate_id = '${raceId}'`,
  ]);
}

/** Le lien d'invitation de l'email capturé pour cette adresse, dès qu'il est écrit. */
export async function invitationLink(email: string, seconds = 60): Promise<string> {
  for (let elapsed = 0; elapsed < seconds * 2; elapsed += 1) {
    if (existsSync(EMAIL_DIR)) {
      for (const file of readdirSync(EMAIL_DIR)) {
        const message = JSON.parse(readFileSync(join(EMAIL_DIR, file), 'utf8')) as {
          to: string[];
          textBody: string;
        };
        const link = /https?:\/\/\S+\/invitation\/[A-Za-z0-9_-]+/.exec(message.textBody)?.[0];
        if (message.to.includes(email) && link !== undefined) return link;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`aucune invitation reçue par ${email} en ${String(seconds)} s`);
}

/**
 * L'administration PLUKA ouvre l'accès inclus de l'édition (Organizer
 * Included) ; l'organisateur importe un inscrit et envoie les invitations.
 * Rend le lien reçu par l'inscrit.
 */
export async function inviteParticipant(
  organizerEmail: string,
  raceId: string,
  participant: { readonly firstName: string; readonly lastName: string; readonly email: string },
): Promise<string> {
  const { client, userId } = await organizerClient(organizerEmail);
  const { data: race } = await serviceClient()
    .from('races')
    .select('edition_id, name, slug')
    .eq('id', raceId)
    .single();
  if (race === null) throw new Error('épreuve introuvable');
  const editionId = race.edition_id as string;

  const invitations = { ...createParticipantInvitationRepositories({ client }) };
  const imports = { participantImports: participantImportRepository({ client }) };
  const actor = { userId };

  const admin = await plukaAdminClient();
  await setEditionParticipantsIncluded(
    {
      repositories: createParticipantInvitationRepositories({ client: admin.client }),
      actor: { userId: admin.userId },
    },
    { editionId, included: true },
  );

  const csv = `Prénom;Nom;E-mail\n${participant.firstName};${participant.lastName};${participant.email}\n`;
  const { importId } = await createParticipantImport(
    { repositories: imports },
    { editionId, fileName: 'inscrits.csv', bytes: new Uint8Array(Buffer.from(csv, 'utf8')) },
  );
  await validateParticipantImport(
    { repositories: imports },
    {
      importId,
      columns: { firstName: 'Prénom', lastName: 'Nom', email: 'E-mail' },
      races: [{ id: raceId, name: race.name as string, slug: race.slug as string }],
    },
  );
  await commitParticipantImport({ repositories: imports }, { importId });

  const sent = await sendParticipantInvitations(
    { repositories: invitations, actor },
    { editionId },
  );
  if (sent < 1) throw new Error('aucune invitation envoyée');
  return invitationLink(participant.email);
}
