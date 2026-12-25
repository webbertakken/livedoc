// The PDF document adapter (docs/specs/035-pdf-documents/files-print-and-sync.md "Repository sync"; native-files.md
// "A PDF document"): a PDF document is written as `<name>.pdf`, its bake made on this machine (pdf-bake.ts); a `.pdf`
// whose bytes are a PDF is adopted as one; a changed file is changed whole, its bytes made the stored file through the
// room's replacement, reason `sync` (pdf-stored.ts). It merges nothing: a file changed on both sides is a conflict,
// settled by `--take`.

import { posix } from 'node:path';
import { ApiError } from '@livedoc/api-client';
import { blobKeyOf, FILE_TAB_MAX_BYTES } from '@livedoc/document';
import { isPdfBytes, PdfLiveChanges } from '@livedoc/pdf-documents';
import { sendBlob } from '@livedoc/agent-verbs';
import type { NativeAdapter, NativeTabRef, Sent } from './native-adapter';
import { readPdfBake, readPdfState } from './pdf-bake';
import { replacePdfStored, type PdfStoredOutcome } from './pdf-stored';

const PDF_EXTENSION = '.pdf';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// The room's refusals that mean LiveDoc moved meanwhile: judged again at the next sync.
const MOVED = new Set(['stored_file_changed', 'live_changes_moved']);

const refusedOf = (refused: Extract<PdfStoredOutcome, { ok: false }>): Sent =>
  MOVED.has(refused.refusal)
    ? { ok: false, stale: true }
    : { ok: false, stale: false, status: refused.status, message: refused.refusal };

const fingerprintOf = (state: Uint8Array) =>
  PdfLiveChanges.fingerprint(PdfLiveChanges.load([state]));

async function pagesOf(bytes: Uint8Array): Promise<number | null> {
  const { pdfPageCount } = await import('@livedoc/pdf-documents/room');
  return pdfPageCount(bytes);
}

/**
 * The file made the stored file: from what LiveDoc holds now (`--take file`, `baseRev` null) or from the revision it
 * was written from. A file taken over a bake keeps LiveDoc's side as a previous version: its bake replaces the stored
 * file first.
 */
async function sendWhole(
  ctx: Parameters<NativeAdapter['sendWhole']>[0],
  ref: NativeTabRef,
  { bytes, baseRev }: Parameters<NativeAdapter['sendWhole']>[2],
): Promise<Sent> {
  const file = new Uint8Array(bytes);
  const pages = isPdfBytes(file) ? await pagesOf(file) : null;
  if (pages === null) return { ok: false, stale: false, status: 422, message: 'not a PDF' };
  const now = await readPdfBake(ctx, ref);
  if (baseRev !== null && now.rev !== baseRev) return { ok: false, stale: true };
  // The file was written as the stored file, lacking LiveDoc's changes: made the stored file, it would drop them.
  if (now.kind === 'unbaked')
    return {
      ok: false,
      stale: false,
      status: 409,
      message: `${plural(now.lacks, 'change')} in LiveDoc ${now.lacks === 1 ? 'is' : 'are'} not in this file`,
    };
  let from = now.stored;
  let at = await fingerprintOf(now.state);
  if (baseRev === null && now.kind === 'baked') {
    ctx.log(`pdf-take-file ${ref.documentId} livedoc-kept`);
    const kept = await replacePdfStored(ctx, ref, {
      bytes: now.bytes,
      from,
      pages: (await pagesOf(now.bytes))!,
      at,
    });
    if (!kept.ok) return refusedOf(kept);
    const after = await readPdfState(ctx, ref);
    from = after.stored;
    at = await fingerprintOf(after.state);
  }
  const replaced = await replacePdfStored(ctx, ref, { bytes: file, from, pages, at });
  if (!replaced.ok) return refusedOf(replaced);
  return { ok: true, threadsResolved: 0, threadsRemoved: 0, repliesRemoved: [], conflicts: [] };
}

export const PDF_DOCUMENT_ADAPTER: NativeAdapter = {
  kind: 'pdf-document',
  noun: 'a PDF document',
  merges: null,
  tabKind: 'pdf',
  extensions: [PDF_EXTENSION],
  holdsTab: () => false,

  extensionFromPath: (path) =>
    posix.extname(path).toLowerCase() === PDF_EXTENSION ? PDF_EXTENSION : null,

  extensionOf: async () => PDF_EXTENSION,

  read: async (ctx, ref) => {
    const { bytes, rev, lacks } = await readPdfBake(ctx, ref);
    return lacks > 0 ? { bytes, rev, lacks } : { bytes, rev };
  },

  // A PDF is compared by its bytes, never by its text: a file moved and changed in one step is not paired.
  textOf: async () => null,

  adopts: ({ path, bytes }) =>
    posix.extname(path).toLowerCase() === PDF_EXTENSION &&
    bytes !== null &&
    bytes.length <= FILE_TAB_MAX_BYTES &&
    isPdfBytes(bytes),

  sendWhole,

  adopt: async (ctx, { name, bytes, placement }) => {
    const file = new Uint8Array(bytes);
    const blob = await blobKeyOf(file);
    try {
      await sendBlob(ctx, blob, file, null);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status >= 500 || error.status === 401) throw error;
      return { ok: false, message: error.code || `http_${error.status}` };
    }
    const documentId = ctx.newId();
    const tabId = ctx.newId();
    const tab = { id: tabId, name, kind: 'pdf', elements: [], blob, size: file.byteLength };
    try {
      await ctx.api.json('/documents', {
        method: 'POST',
        // No source: a linked folder's file is the person's own, only mirrored here.
        body: JSON.stringify({ id: documentId, name, ...placement, tabs: [tab] }),
      });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status >= 500 || error.status === 401) throw error;
      return { ok: false, message: error.code || `http_${error.status}` };
    }
    ctx.log(`pdf-adopted ${documentId} bytes=${file.byteLength}`);
    return { ok: true, documentId, tabId };
  },
};
