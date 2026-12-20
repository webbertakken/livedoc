// The bytes of the blobs a PDF's live changes draw (docs/specs/035-pdf-documents/live-editing-and-storage.md
// "Storage"): pictures added or put in another's place, and the pictures and PDFs watermarks draw, read from the
// document by their keys, each once into a cache the caller keeps. One not read is left out, logged, and asked again.
import type { BlobKey } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import type { ReadPicture } from './download-pdf';

/** Each blob's bytes, by key, each read once into `cache`; one that is not read is left out, and logged. */
export async function readBlobBytes(
  keys: readonly BlobKey[],
  read: ReadPicture | undefined,
  cache: Map<string, Promise<Uint8Array | null>>,
): Promise<Map<string, Uint8Array>> {
  const bytes = new Map<string, Uint8Array>();
  if (!read) return bytes;
  const bytesOf = (key: BlobKey) => {
    let held = cache.get(key);
    if (!held) {
      held = read(key).catch((error: unknown) => {
        debugLog(`[pdf] picture-read-failed key=${key.slice(0, 8)}`, String(error));
        cache.delete(key);
        return null;
      });
      cache.set(key, held);
    }
    return held;
  };
  const each = await Promise.all(keys.map(bytesOf));
  for (const [at, held] of each.entries()) if (held) bytes.set(keys[at]!, held);
  return bytes;
}
