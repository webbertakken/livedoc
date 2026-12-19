// LiveDoc documents joining Combine files (docs/specs/035-pdf-documents/organising-pages.md "Combining files"): which
// of a document's tabs may be combined, what its row is named, and each written as PDF as it joins. A PDF document
// is its bake, every live change in it, made by an engine of its own, or its stored file where nobody changed it; a
// protected one waits for its password before it is baked. A canvas tab is as Download as PDF writes it.
import type { TabSummary } from '@livedoc/api-schema';
import { tabKindOf, type BlobKey, type Tab } from '@livedoc/document';
import { PdfLiveChanges, type PdfEngine } from '@livedoc/pdf-documents';
import { apiLoadDocument } from '@/lib/api/documents';
import type { PdfDocumentScope, PdfStateRead } from '@/lib/api/pdf-documents';
import { apiLoadTab } from '@/lib/api/tabs';
import { debugLog } from '@/lib/debug-log';
import { isOfflineId } from '@/lib/offline/offline-ids';
import { bakePictures } from './download-pdf';
import { startPdfEngineWorker } from './pdf-engine-client';
import { pdfReadsOf } from './pdf-home';

/** How a tab is written as PDF to join (text documents and spreadsheets join in a later slice). */
export type CombineDocumentKind = 'pdf' | 'canvas';

const KINDS: Readonly<Record<string, CombineDocumentKind>> = {
  pdf: 'pdf',
  diagram: 'canvas',
  'event-storming': 'canvas',
};

/** How `tab` is written as PDF to join, or null where it may not be combined. */
export function combineDocumentKind(tab: TabSummary): CombineDocumentKind | null {
  if (tab.drawingOf || tab.outOfScope) return null;
  return KINDS[tabKindOf(tab)] ?? null;
}

/** The tabs of a document that may be combined, in the tab list's order. */
export function combineDocumentTabs(tabs: readonly TabSummary[]): TabSummary[] {
  return tabs.filter((tab) => combineDocumentKind(tab) !== null);
}

/** A row's name: the document's, "Roadmap"; one of several tabs of it, "Roadmap, Overview". */
export function combineDocumentRowName(document: string, tab: string, several: boolean): string {
  const own = document.trim() || 'Untitled';
  return several && tab.trim() ? `${own}, ${tab.trim()}` : own;
}

/** A PDF document's bake that waits for its stored file's open password. */
export type CombineBakeWaiting = {
  readonly stored: Uint8Array<ArrayBuffer>;
  readonly update: Uint8Array;
  readonly pictures: ReadonlyMap<string, Uint8Array>;
};

/** A bake by an engine of its own: the bytes, that it needs the open password, or that it could not be written. */
export type CombineBaked =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false; readonly reason: 'password' | 'unwritten' };

export type CombineDocumentWritten =
  | {
      readonly ok: true;
      /** The PDF it joins as; for a bake waiting for a password, the stored file, read for its facts. */
      readonly bytes: Uint8Array<ArrayBuffer>;
      readonly waiting: CombineBakeWaiting | null;
    }
  | { readonly ok: false; readonly reason: 'unread' | 'unwritten' };

/** A document's tab, as the person chose it. */
export type CombineDocumentSource = {
  readonly ownerId: string;
  readonly documentId: string;
  readonly tab: TabSummary;
};

export type CombineDocumentDeps = {
  readonly loadState: (scope: PdfDocumentScope) => Promise<PdfStateRead>;
  readonly readBlob: (scope: PdfDocumentScope, key: BlobKey) => Promise<Uint8Array<ArrayBuffer>>;
  /** The stored file opened with `password` in an engine of its own, the live changes baked in. */
  readonly bake: (waiting: CombineBakeWaiting, password: string | null) => Promise<CombineBaked>;
  readonly loadTab: (source: CombineDocumentSource) => Promise<Tab | null>;
  /** A canvas tab as Download as PDF writes it. */
  readonly writeCanvas: (
    tab: Tab,
    source: CombineDocumentSource,
  ) => Promise<Uint8Array<ArrayBuffer>>;
};

/** Writes the chosen tab as PDF; each one written, and each that could not be read or written, is logged. */
export async function writeCombineDocument(
  source: CombineDocumentSource,
  deps: CombineDocumentDeps,
): Promise<CombineDocumentWritten> {
  const kind = combineDocumentKind(source.tab);
  if (!kind) return { ok: false, reason: 'unread' };
  const started = Date.now();
  const written = (
    bytes: Uint8Array<ArrayBuffer>,
    baked: boolean,
    waiting: CombineBakeWaiting | null,
  ) => {
    debugLog(
      `[pdf] combine-document kind=${kind} baked=${baked} bytes=${bytes.byteLength} ms=${Date.now() - started}`,
    );
    return { ok: true, bytes, waiting } as const;
  };
  const unread = (error: unknown): CombineDocumentWritten => {
    debugLog('[pdf] combine-document-unread what=tab', String(error));
    return { ok: false, reason: 'unread' };
  };
  if (kind === 'canvas') {
    const tab = await deps.loadTab(source).catch(() => null);
    if (!tab) return unread('no tab');
    try {
      return written(await deps.writeCanvas(tab, source), false, null);
    } catch (error) {
      debugLog('[pdf] combine-file-refused reason=unwritten', String(error));
      return { ok: false, reason: 'unwritten' };
    }
  }
  const scope = {
    ownerId: source.ownerId,
    documentId: source.documentId,
    tabId: source.tab.id,
    shareCode: null,
  };
  let stored: Uint8Array<ArrayBuffer>;
  let state: PdfStateRead;
  try {
    state = await deps.loadState(scope);
    stored = await deps.readBlob(scope, state.storedFile);
  } catch (error) {
    return unread(error);
  }
  const doc = PdfLiveChanges.load([state.update]);
  if (PdfLiveChanges.isEmpty(doc)) return written(stored, false, null);
  const update = PdfLiveChanges.encode(doc);
  const pictures = await bakePictures(update, (key) => deps.readBlob(scope, key));
  const waiting = { stored, update, pictures };
  const baked = await deps.bake(waiting, null);
  if (baked.ok) return written(baked.bytes, true, null);
  if (baked.reason === 'password') return written(stored, false, waiting);
  debugLog('[pdf] combine-file-refused reason=unwritten');
  return { ok: false, reason: 'unwritten' };
}

/** The tabs of the person's document `documentId` that may be combined; null where it cannot be read (logged). */
export async function readCombineDocumentTabs(
  ownerId: string,
  documentId: string,
): Promise<TabSummary[] | null> {
  try {
    const loaded = await apiLoadDocument(ownerId, documentId);
    if (loaded) return combineDocumentTabs(loaded.tabs);
    debugLog('[pdf] combine-document-unread what=document', 'gone');
  } catch (error) {
    debugLog('[pdf] combine-document-unread what=document', String(error));
  }
  return null;
}

/** Where a document's live changes and bytes are read: This Browser's record for one kept here, else its room. */
const readsOf = async (documentId: string) =>
  pdfReadsOf((await isOfflineId(documentId)) ? 'this-browser' : 'room');

/**
 * The browser's reads and writes of another document: its room's doors or This Browser's record, an engine of its
 * own, the canvas export.
 */
export function browserCombineDocuments(): CombineDocumentDeps {
  return {
    loadState: async (scope) => (await readsOf(scope.documentId)).loadState(scope),
    readBlob: async (scope, key) => (await readsOf(scope.documentId)).readBlob(scope, key),
    bake: browserCombineBake(),
    loadTab: (source) => apiLoadTab(source.ownerId, source.documentId, source.tab.id, null),
    // The canvas renderer loads only when a canvas joins: the PDF surface carries none of it.
    writeCanvas: async (tab, source) =>
      (await import('./pdf-combine-canvas')).combineCanvasPdf(tab, source),
  };
}

/** The browser's bake of another PDF document: an engine of its own, closed once it has answered. */
export function browserCombineBake(
  start: () => Pick<PdfEngine, 'open' | 'unlock' | 'bake' | 'close'> = () => startPdfEngineWorker(),
): CombineDocumentDeps['bake'] {
  return async ({ stored, update, pictures }, password) => {
    const engine = start();
    try {
      // The worker takes the buffer it is handed: the stored file stays here for a bake after its password.
      let opened = await engine.open(stored.slice());
      if (!opened.ok && opened.needsPassword) {
        if (password === null) return { ok: false, reason: 'password' };
        opened = await engine.unlock(password);
        if (!opened.ok && opened.needsPassword) return { ok: false, reason: 'password' };
      }
      if (!opened.ok) return { ok: false, reason: 'unwritten' };
      const baked = await engine.bake(update, pictures);
      if (!baked.ok) debugLog(`[pdf] bake-refused reason=${baked.refusal} where=combine`);
      return baked.ok ? { ok: true, bytes: baked.bytes } : { ok: false, reason: 'unwritten' };
    } catch (error) {
      debugLog('[pdf] combine-file-refused reason=unwritten', String(error));
      return { ok: false, reason: 'unwritten' };
    } finally {
      await engine.close().catch(() => undefined);
    }
  };
}
