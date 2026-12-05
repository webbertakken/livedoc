// A repository file made a PDF document's stored file (docs/specs/035-pdf-documents/files-print-and-sync.md
// "Repository sync"; live-editing-and-storage.md "Replacing the stored file", Without a socket): through the one
// module every replacement goes through, its bytes stored for the document, then asked of the room's judge by
// POST .../stored, reason `sync`, answered by name.

import type { VerbContext } from '@livedoc/agent-verbs';
import { ApiError } from '@livedoc/api-client';
import type { PdfStoredRequest } from '@livedoc/api-schema';
import type { BlobKey } from '@livedoc/document';
import { replaceStoredFile } from '@livedoc/pdf-documents';
import { sendBlob } from './blob-send';
import type { NativeTabRef } from './native-adapter';

export type PdfStoredInput = {
  bytes: Uint8Array<ArrayBuffer>;
  /** The stored file it replaces, as the tab named it when read. */
  from: BlobKey;
  pages: number;
  /** The fingerprint of the live changes the new file holds. */
  at: string;
};

/** Made the stored file (its key); or refused: by the room's name and status, or the bytes not stored. */
export type PdfStoredOutcome =
  { ok: true; blob: BlobKey } | { ok: false; status: number; refusal: string };

/** Asks the room to make `bytes` the tab's stored file. A refused credential and a failure past 500 throw. */
export async function replacePdfStored(
  ctx: VerbContext,
  ref: NativeTabRef,
  input: PdfStoredInput,
): Promise<PdfStoredOutcome> {
  const path = `/documents/${encodeURIComponent(ref.documentId)}/pdf-documents/${encodeURIComponent(ref.tabId)}/stored`;
  let refused: { status: number; refusal: string } | null = null;
  let stored: unknown = null;
  const replaced = await replaceStoredFile(
    {
      store: async (key, bytes) => {
        try {
          return await sendBlob(ctx, key, bytes, ref.documentId);
        } catch (error) {
          stored = error;
          throw error;
        }
      },
      ask: async ({ from, blob, size, pages, reason, at }) => {
        const body: PdfStoredRequest = { from, blob, size, pages, reason, at };
        try {
          await ctx.api.json(path, { method: 'POST', body: JSON.stringify(body) });
          return true;
        } catch (error) {
          if (!(error instanceof ApiError) || error.status >= 500 || error.status === 401)
            throw error;
          refused = { status: error.status, refusal: error.code || `http_${error.status}` };
          return false;
        }
      },
      log: (line, detail) => ctx.log([line, detail].filter(Boolean).join(' ')),
    },
    {
      tabId: ref.tabId,
      storedFile: input.from,
      pages: input.pages,
      reason: 'sync',
      bytes: input.bytes,
      at: input.at,
    },
  );
  if (replaced.outcome !== 'asked') {
    // The bytes were not stored: a refused credential or a failing store throws as any read does; a refusal by name
    // (no file storage, the allowance passed) is the answer.
    const error = stored;
    if (!(error instanceof ApiError) || error.status >= 500 || error.status === 401) throw error;
    ctx.log(`pdf-stored-refused ${ref.documentId} name=${error.code || error.status}`);
    return { ok: false, status: error.status, refusal: error.code || `http_${error.status}` };
  }
  if (!replaced.stored) {
    const { status, refusal } = refused!;
    ctx.log(`pdf-stored-refused ${ref.documentId} name=${refusal}`);
    return { ok: false, status, refusal };
  }
  ctx.log(`pdf-stored ${ref.documentId} reason=sync to=${replaced.asking.blob.slice(0, 8)}`);
  return { ok: true, blob: replaced.asking.blob };
}
