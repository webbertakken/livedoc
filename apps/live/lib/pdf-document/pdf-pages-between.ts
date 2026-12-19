// Pages pasted from another PDF document (docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating":
// Between two PDF documents): the document they came from read as it is stored and changed now, by an engine of its
// own, its live order worked out from its stored pages, and its bake cut down to the pages held that still stand, in
// that order. What may not or cannot be read is said by the document's name.
import { PdfLiveChanges, type PageName, type PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakePictures } from './download-pdf';
import type { CombineDocumentDeps } from './pdf-combine-documents';
import { browserCombineDocuments } from './pdf-combine-documents';
import { startPdfEngineWorker } from './pdf-engine-client';
import type { HeldPages } from './pdf-pages-held';

/** What a paste from another PDF document says `(default)` (organising-pages.md "Errors"). */
export const PdfPagesBetweenCopy = {
  notCopiedOut: (name: string) => `${name}'s pages can't be copied out of it.`,
  protected: (name: string) =>
    `${name} is protected. Insert its pages from Insert, which asks its password.`,
  unread: (name: string) => `${name} couldn't be read.`,
  stayed: (name: string) => `${name} isn't open, so its pages stay there too.`,
} as const;

/** Why the pages held could not be read, logged as `pages-refused`; `gone` where none of them stands any more. */
export type HeldPagesRefusal = 'protected' | 'unread' | 'gone';

export type HeldPagesRead =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer>; readonly count: number }
  | { readonly ok: false; readonly reason: HeldPagesRefusal };

export type HeldPagesDeps = Pick<CombineDocumentDeps, 'loadState' | 'readBlob'> & {
  /** An engine of its own, closed once it has answered. */
  readonly start: () => Pick<PdfEngine, 'open' | 'bake' | 'keepPages' | 'close'>;
};

/** The pages held, read from the document they came from as a PDF of just them, in its order now. */
export async function readHeldPages(held: HeldPages, deps: HeldPagesDeps): Promise<HeldPagesRead> {
  const { ownerId, documentId, tabId, shareCode } = held.from;
  const scope = { ownerId, documentId, tabId, shareCode };
  let stored: Uint8Array<ArrayBuffer>;
  let update: Uint8Array;
  try {
    const state = await deps.loadState(scope);
    update = state.update;
    stored = await deps.readBlob(scope, state.storedFile);
  } catch (error) {
    debugLog('[pdf] pages-refused reason=unread', String(error));
    return { ok: false, reason: 'unread' };
  }
  const engine = deps.start();
  try {
    // The worker takes the buffer it is handed: the stored file stays here for a bake without changes.
    const opened = await engine.open(stored.slice());
    if (!opened.ok) {
      const reason = opened.needsPassword ? 'protected' : 'unread';
      debugLog(`[pdf] pages-refused reason=${reason}`);
      return { ok: false, reason };
    }
    const doc = PdfLiveChanges.load([update]);
    const order = PdfLiveChanges.pageOrder(
      doc,
      opened.pages.map(({ name }) => name),
    );
    const wanted = new Set<PageName>(held.pages);
    const indexes = order.flatMap((name, at) => (wanted.has(name) ? [at] : []));
    if (indexes.length === 0) {
      debugLog('[pdf] pages-refused reason=nothing-held');
      return { ok: false, reason: 'gone' };
    }
    let whole = stored;
    if (!PdfLiveChanges.isEmpty(doc)) {
      const pictures = await bakePictures(update, (key) => deps.readBlob(scope, key));
      const baked = await engine.bake(update, pictures);
      if (!baked.ok) {
        debugLog(`[pdf] bake-refused reason=${baked.refusal} where=paste`);
        return { ok: false, reason: 'unread' };
      }
      whole = baked.bytes;
    }
    const kept = await engine.keepPages(whole, indexes);
    if (!kept) {
      debugLog('[pdf] pages-refused reason=unread', 'not kept');
      return { ok: false, reason: 'unread' };
    }
    return { ok: true, bytes: kept, count: indexes.length };
  } catch (error) {
    debugLog('[pdf] pages-refused reason=unread', String(error));
    return { ok: false, reason: 'unread' };
  } finally {
    await engine.close().catch(() => undefined);
  }
}

/** The browser's reads of another document, and an engine worker of its own. */
export function browserHeldPagesDeps(): HeldPagesDeps {
  const { loadState, readBlob } = browserCombineDocuments();
  return { loadState, readBlob, start: () => startPdfEngineWorker() };
}
