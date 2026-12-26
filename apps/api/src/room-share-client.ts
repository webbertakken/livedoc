// A change of owner's half of "One owner" (docs/specs/006-document/tab-document-many-to-many.md): the rooms of the
// documents that changed hands part from the documents that did not come with them. Called by the writes that change
// `documents.owner_id` (db/teams.ts, db/documents.ts), so no caller of theirs has to remember it. Best effort: until a
// room is reached nothing passes its doors anyway (document-room/tab-share-owners.ts).

import { documentRoom } from './document-room/document-client';
import type { Env } from './types';

// Rooms asked at a time, as when a member's sessions are closed (room-access-client.ts).
export const PART_CONCURRENCY = 10;
// The most rooms one change of owner asks, a request's calls being counted. Production's largest team holds 20
// documents (2026-10-06). The documents past it part at their doors.
export const PART_DOCUMENTS_MAX = 400;
// How long a change of owner waits for its rooms, all of them together.
export const PART_WAIT_MS = 5_000;

export async function partSharedTabs(env: Env, documentIds: readonly string[]): Promise<void> {
  if (documentIds.length === 0) return;
  const waiting = documentIds.slice(0, PART_DOCUMENTS_MAX);
  const asked = waiting.length;
  let parted = 0;
  let late = false;
  const worker = async () => {
    for (let id = waiting.shift(); id !== undefined && !late; id = waiting.shift()) {
      try {
        await documentRoom(env, id).partShares();
        parted += 1;
      } catch (error) {
        console.warn('[tab-shares] owner change did not reach the room', {
          documentId: id,
          error: String(error),
        });
      }
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(Array.from({ length: PART_CONCURRENCY }, worker)),
    new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        late = true;
        resolve();
      }, PART_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  console.info('[tab-shares] owner changed', {
    documents: documentIds.length,
    asked,
    parted,
    late,
  });
}
