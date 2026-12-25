// A write the database refused because a ceiling on kept bytes was met (docs/specs/016-platform/kept-bytes.md): the
// triggers raise it from whichever statement met it, so it is told by the error, never by the route.
import {
  STORAGE_FULL_ERROR,
  STORAGE_FULL_REASONS,
  storageFullWords,
  type StorageFullBody,
  type StorageFullReason,
} from '@livedoc/api-schema';
import { json } from '../responses';

const RAISED = /\bkept_full:([a-z]+)/;

/** Which ceiling refused a write, or null for any other failure. An error keeps its text on its way out of a room. */
export function storageFullReason(error: unknown): StorageFullReason | null {
  const raised = error instanceof Error ? RAISED.exec(error.message)?.[1] : undefined;
  return STORAGE_FULL_REASONS.find((reason) => reason === raised) ?? null;
}

/** The answer to a write there is no room for, logged; null for any other failure. */
export function storageFullResponse(error: unknown, request: Request): Response | null {
  const reason = storageFullReason(error);
  if (reason === null) return null;
  const guest = !request.headers.has('Authorization');
  console.warn(
    `[kept-bytes] refused reason=${reason} guest=${guest} path=${new URL(request.url).pathname.split('/', 3).join('/')}`,
  );
  const body: StorageFullBody = {
    error: STORAGE_FULL_ERROR,
    reason,
    message: storageFullWords(reason, guest),
  };
  return json(body, { status: 403 });
}

/** Runs a write the person's request does not depend on: one there is no room for is left out, logged. */
export async function unlessStorageFull<T>(write: () => Promise<T>, otherwise: T): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const reason = storageFullReason(error);
    if (reason === null) throw error;
    console.warn(`[kept-bytes] left_out reason=${reason}`);
    return otherwise;
  }
}
