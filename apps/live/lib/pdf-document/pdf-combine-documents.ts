// LiveDoc documents joining Combine files (docs/specs/035-pdf-documents/organising-pages.md "Combining files"): which
// of a document's tabs may be combined, what its row is named, and each written as PDF as it joins. A PDF document
// is its bake, every live change in it, made by an engine of its own, or its stored file where nobody changed it; a
// protected one waits for its password before it is baked. A canvas tab is as Download as PDF writes it; a
// spreadsheet, every sheet of it as one row, as its Download > PDF writes them.
import type { LiveDoc, TabSummary } from '@livedoc/api-schema';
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

/** How a tab is written as PDF to join (a text document joins as the PDF copy kept of it). */
export type CombineDocumentKind = 'pdf' | 'canvas' | 'spreadsheet';

const KINDS: Readonly<Record<string, CombineDocumentKind>> = {
  pdf: 'pdf',
  diagram: 'canvas',
  'event-storming': 'canvas',
  sheet: 'spreadsheet',
};

/** How `tab` is written as PDF to join, or null where it may not be combined. */
export function combineDocumentKind(tab: TabSummary): CombineDocumentKind | null {
  if (tab.drawingOf || tab.outOfScope) return null;
  return KINDS[tabKindOf(tab)] ?? null;
}

/**
 * The tabs of a document that may be combined, in the tab list's order. A spreadsheet is one, its first sheet's tab
 * standing for every sheet, and its other tabs none; a sheet tab of any other document is none.
 */
export function combineDocumentTabs(document: Pick<LiveDoc, 'tabs' | 'workbook'>): TabSummary[] {
  const sheet = (tab: TabSummary) => combineDocumentKind(tab) === 'spreadsheet';
  if (document.workbook) return document.tabs.filter(sheet).slice(0, 1);
  return document.tabs.filter((tab) => combineDocumentKind(tab) !== null && !sheet(tab));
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
  /** A spreadsheet, every sheet of it, as its Download > PDF writes them; null where it makes no PDF. */
  readonly writeSpreadsheet: (
    source: CombineDocumentSource,
  ) => Promise<Uint8Array<ArrayBuffer> | null>;
};

/** Where a PDF is read and written from: its state and its stored file, and an engine to bake them. */
type PdfSource = Pick<CombineDocumentDeps, 'loadState' | 'readBlob' | 'bake'>;

/**
 * A PDF as it stands: its bake, every live change in it, or its stored file where nobody changed it; a protected one
 * with changes waits for its password. What cannot be read throws.
 */
export async function writeStandingPdf(
  scope: PdfDocumentScope,
  source: PdfSource,
): Promise<(CombineDocumentWritten & { readonly ok: true; readonly baked: boolean }) | null> {
  const state = await source.loadState(scope);
  const stored = await source.readBlob(scope, state.storedFile);
  const doc = PdfLiveChanges.load([state.update]);
  if (PdfLiveChanges.isEmpty(doc)) return { ok: true, bytes: stored, baked: false, waiting: null };
  const update = PdfLiveChanges.encode(doc);
  const pictures = await bakePictures(update, (key) => source.readBlob(scope, key));
  const waiting = { stored, update, pictures };
  const baked = await source.bake(waiting, null);
  if (baked.ok) return { ok: true, bytes: baked.bytes, baked: true, waiting: null };
  if (baked.reason === 'password') return { ok: true, bytes: stored, baked: false, waiting };
  return null;
}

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
  if (kind === 'spreadsheet') {
    // What cannot be read throws; what is read but makes no PDF is null.
    const bytes = await deps.writeSpreadsheet(source).catch((error: unknown) => unread(error));
    if (bytes instanceof Uint8Array) return written(bytes, false, null);
    if (bytes !== null) return bytes;
    debugLog('[pdf] combine-file-refused reason=unwritten');
    return { ok: false, reason: 'unwritten' };
  }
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
  try {
    const standing = await writeStandingPdf(scope, deps);
    if (standing) return written(standing.bytes, standing.baked, standing.waiting);
  } catch (error) {
    return unread(error);
  }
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
    if (loaded) return combineDocumentTabs(loaded);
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
    // As the canvas renderer, the spreadsheet's print loads only when a spreadsheet joins.
    writeSpreadsheet: async (source) =>
      (await import('./pdf-combine-spreadsheet')).combineSpreadsheetPdf(source),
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
