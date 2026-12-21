// Sending a file's bytes to the blob store from the command line (docs/specs/006-document/blob-store.md "Getting
// bytes in"): the store is asked first, so bytes it holds are never sent again; a file up to
// FILE_SINGLE_UPLOAD_MAX_BYTES goes in one request, a larger one in parts, an unfinished upload resumed from the parts
// storage has. With a document the bytes are its owner's, else the caller's own.

import type { VerbContext } from '../define';
import { FILE_SINGLE_UPLOAD_MAX_BYTES, type BlobKey } from '@livedoc/document';

type Begun = { held: true } | { held?: false; upload: string; partBytes: number; parts: number[] };

const BYTES = { 'Content-Type': 'application/octet-stream' };

/**
 * Stores the bytes under their key unless held already; `held` says they were. A refusal throws `ApiError`.
 * `singleMax`: the most sent in one request, the store's own unless a test hands a smaller.
 */
export async function sendBlob(
  ctx: Pick<VerbContext, 'api' | 'log'>,
  key: BlobKey,
  bytes: Uint8Array<ArrayBuffer>,
  documentId: string | null,
  singleMax = FILE_SINGLE_UPLOAD_MAX_BYTES,
): Promise<{ held: boolean }> {
  const on = documentId === null ? '' : `document=${encodeURIComponent(documentId)}`;
  const at = (rest = '', query = '') =>
    `/files/${key}${rest}${query || on ? `?${[query, on].filter(Boolean).join('&')}` : ''}`;
  if ((await ctx.api.json<{ held: boolean }>(at())).held) return { held: true };
  const size = bytes.byteLength;
  if (size <= singleMax) {
    await ctx.api.text(at(), { method: 'PUT', headers: BYTES, body: bytes });
    ctx.log(`blob-sent ${key.slice(0, 8)} bytes=${size} parts=1`);
    return { held: false };
  }
  const begun = await ctx.api.json<Begun>(at('/uploads', `size=${size}`), { method: 'POST' });
  if (begun.held) return { held: true };
  const { upload, partBytes } = begun;
  const stored = new Set(begun.parts);
  // The store says how large a part is: every part that size but the last.
  const count = Math.ceil(size / partBytes);
  for (let n = 1; n <= count; n++) {
    if (stored.has(n)) continue;
    const part = bytes.subarray((n - 1) * partBytes, Math.min(n * partBytes, size));
    await ctx.api.text(at(`/uploads/${encodeURIComponent(upload)}/parts/${n}`), {
      method: 'PUT',
      headers: BYTES,
      body: part,
    });
  }
  await ctx.api.text(at(`/uploads/${encodeURIComponent(upload)}/complete`), { method: 'POST' });
  ctx.log(`blob-sent ${key.slice(0, 8)} bytes=${size} parts=${count} resumed=${stored.size}`);
  return { held: false };
}
