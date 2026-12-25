// A write the api had no room for (docs/specs/016-platform/kept-bytes.md "What a person reads"), heard where every
// request passes (lib/api/core.ts) and said by one notice, so a caller that only knows "failed" still tells what is
// full and what can be done.
import { STORAGE_FULL_ERROR, type StorageFullBody } from '@livedoc/api-schema';

type Listener = (message: string) => void;
const listeners = new Set<Listener>();

export function onStorageFull(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Tells the notice where a response is the refusal of a write there is no room for; any other is left alone. */
export async function noteStorageFull(response: Response): Promise<void> {
  if (response.status !== 403) return;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as Partial<StorageFullBody> | null;
  if (body?.error !== STORAGE_FULL_ERROR || typeof body.message !== 'string') return;
  for (const listener of listeners) listener(body.message);
}
