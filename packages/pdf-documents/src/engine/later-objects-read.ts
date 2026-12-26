// What the saves after a signature changed, by the file's objects, or that they can't be read (docs/specs/
// 035-pdf-documents/signing.md "What came after a signature is said whole"): read by later-revisions.ts, judged by
// later-objects.ts. What can't be read is another change, and the log says why.
import type { PdfEngineLog } from '../engine-contract';
import { OBJECTS_UNREAD, type ObjectChanges } from '../later-changes';
import { laterObjects } from './later-objects';
import { laterRevisions } from './later-revisions';
import { Refused } from './pdf-syntax-read';

export async function laterObjectsOf(
  file: Uint8Array,
  signedBytes: number,
  password: string | null,
  log: PdfEngineLog,
): Promise<ObjectChanges> {
  const unread = (reason: string): ObjectChanges => {
    log(`[pdf] later-objects-unread reason=${reason} bytes=${signedBytes}`);
    return OBJECTS_UNREAD;
  };
  const revisions = await laterRevisions(file, signedBytes, password);
  if ('unread' in revisions) return unread(revisions.unread);
  try {
    return laterObjects(revisions, log);
  } catch (error) {
    if (error instanceof Refused) return unread(error.refusal);
    // The writer throws its own errors for a file it can't follow: the changes are named, never passed over.
    return unread(error instanceof Error ? error.name : 'error');
  }
}
