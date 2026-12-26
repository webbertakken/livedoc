// The api's half of "access changes end the sessions they affect" (docs/specs/015-api/api.md): ask
// a document's room to close the sessions an access change no longer admits. Best-effort, like the
// share-op broadcast: the D1 write before it is the change, and every later API call and room join
// is gated on it, so a room that can't be reached is logged rather than failing the request.

import { adderKeyFor } from './adder-key';
import { listDocumentsByTeam, listTeamMembers } from './db';
import { personTagFor } from './person-tag';
import type { WsAdmission } from './db/ws-tickets';
import type { AccessCloseMatch, PersonKeys } from './room-access';
import { admissionUntil, type AdmissionRenewal, type RenewalOutcome } from './room-admission';
import { roomFetch } from './room-client';
import type { Env } from './types';

// The api never waits on one room longer than this.
const ROOM_ACCESS_CLOSE_TIMEOUT_MS = 3_000;
// A team's documents are closed this many rooms at a time, so a large library is a steady trickle
// of small calls rather than one burst. Production's largest team holds 20 documents (2026-10-06).
export const TEAM_ROOM_CLOSE_CONCURRENCY = 10;
// The most rooms one change to a team touches: its most recently saved documents. A session on a
// document past the cap ends with its admission (room-admission.ts).
export const TEAM_ROOM_CLOSE_MAX_DOCUMENTS = 500;

async function closeRoomSessions(
  env: Env,
  documentId: string,
  close: AccessCloseMatch,
): Promise<boolean> {
  try {
    const res = await roomFetch(
      env,
      documentId,
      '/close-sessions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(close),
      },
      ROOM_ACCESS_CLOSE_TIMEOUT_MS,
    );
    if (!res.ok) throw new Error(`status ${res.status}`);
    return true;
  } catch (err) {
    console.warn('[room-access] close did not reach the room', {
      documentId,
      match: close.match,
      error: String(err),
    });
    return false;
  }
}

// A page showed its access again: tell its session, by the ask the room put to it alone. `unreached` leaves
// the session waiting, and the room ends it when no answer comes.
export async function renewRoomAdmission(
  env: Env,
  documentId: string,
  ask: string,
  { endsAt, payer, ...admission }: WsAdmission,
): Promise<RenewalOutcome | 'unreached'> {
  const renewal: AdmissionRenewal = {
    ...admission,
    ask,
    payer: payer ?? null,
    until: admissionUntil(endsAt, Date.now()),
  };
  try {
    const res = await roomFetch(
      env,
      documentId,
      '/renew-admission',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(renewal),
      },
      ROOM_ACCESS_CLOSE_TIMEOUT_MS,
    );
    if (res.ok) return 'renewed';
    if (res.status === 409) return 'narrowed';
    if (res.status === 404) return 'unknown';
    throw new Error(`status ${res.status}`);
  } catch (err) {
    console.warn('[room-access] renewal did not reach the room', {
      documentId,
      error: String(err),
    });
    return 'unreached';
  }
}

// A share password was set: every session a share code admitted meets the gate again.
export function closeShareCodeSessions(env: Env, documentId: string): Promise<boolean> {
  return closeRoomSessions(env, documentId, { match: 'share-code' });
}

// A workbench pairing ended (unpaired, or its token revoked): close the sockets it opened on one document
// (docs/specs/013-workspace/workbench-embeds.md), with WORKBENCH_ENDED_CLOSE.
export function closeWorkbenchSessions(
  env: Env,
  documentId: string,
  pairingId: string,
): Promise<boolean> {
  return closeRoomSessions(env, documentId, { match: 'workbench', pairingId });
}

// How a room knows a person: what their tickets carried, so no account id reaches it.
async function personKeysFor(documentId: string, personId: string): Promise<PersonKeys> {
  return {
    personTag: await personTagFor(documentId, personId),
    adderKey: await adderKeyFor(documentId, personId),
  };
}

type RoomsClosed = { rooms: number; unreached: number; truncated: boolean };

// `close` on each of a team's documents, a few rooms at a time; `why` names the change in the log.
async function closeInEachRoom<T extends { id: string }>(
  documents: readonly T[],
  close: (document: T) => Promise<boolean>,
  why: { change: string; teamId: string },
): Promise<RoomsClosed> {
  const asked = documents.slice(0, TEAM_ROOM_CLOSE_MAX_DOCUMENTS);
  let unreached = 0;
  for (let i = 0; i < asked.length; i += TEAM_ROOM_CLOSE_CONCURRENCY) {
    const reached = await Promise.all(asked.slice(i, i + TEAM_ROOM_CLOSE_CONCURRENCY).map(close));
    unreached += reached.filter((ok) => !ok).length;
  }
  const outcome = {
    rooms: asked.length,
    unreached,
    truncated: documents.length > asked.length,
  };
  console.info('[room-access] team sessions closed', { ...why, ...outcome });
  return outcome;
}

// A member left or was removed from a team: end their sessions on each of the team's documents.
export async function closeMemberTeamSessions(
  env: Env,
  teamId: string,
  userId: string,
): Promise<RoomsClosed> {
  return closeInEachRoom(
    await listDocumentsByTeam(env, teamId),
    async ({ id }) =>
      closeRoomSessions(env, id, { match: 'person', ...(await personKeysFor(id, userId)) }),
    { change: 'member-left', teamId },
  );
}

// Who owns a document and whose team it is in, as it now stands.
export type DocumentPlace = { id: string; ownerId: string; teamId: string | null };

// A document left its team or went to another: end every session of somebody who may no longer open it
// without a link. Named are those who may, so nobody who was there before has to be known.
export async function closeFormerPeopleSessions(
  env: Env,
  { id, ownerId, teamId }: DocumentPlace,
): Promise<boolean> {
  const personIds = teamId
    ? (await listTeamMembers(env, teamId)).flatMap((m) =>
        m.status === 'joined' && m.userId ? [m.userId] : [],
      )
    : [ownerId];
  const people = await Promise.all(
    personIds.map(async (personId) => ({
      ...(await personKeysFor(id, personId)),
      owner: personId === ownerId,
    })),
  );
  return closeRoomSessions(env, id, { match: 'people', people });
}

// A team was deleted and its documents went home to their owners: end everybody else's sessions on them.
export async function closeDeletedTeamSessions(
  env: Env,
  teamId: string,
  documents: readonly Pick<DocumentPlace, 'id' | 'ownerId'>[],
): Promise<RoomsClosed> {
  return closeInEachRoom(
    documents,
    ({ id, ownerId }) => closeFormerPeopleSessions(env, { id, ownerId, teamId: null }),
    { change: 'team-deleted', teamId },
  );
}
