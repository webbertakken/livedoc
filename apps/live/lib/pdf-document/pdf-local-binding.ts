// Binds a PDF document's live changes to This Browser (docs/specs/035-pdf-documents/live-editing-and-storage.md "A
// PDF document in This Browser"): the binding every live tab kind has there, with what the PDF document declares of
// its own. There is no room, so nothing is refused and nothing waits to be confirmed: the changes are saved into the
// document's offline record, and the save status says so. A flattening here replaces the stored file ("Flattening here
// replaces the stored file"): the binding hears of it, from this page, another browser tab or a save refused for it,
// and tells its surface, carrying what it had not saved yet.
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  PDF_LOCAL_SAVE_MS,
  PDF_LOCAL_SAVE_RETRY_MS,
  PdfLiveChanges,
  PdfUnconfirmed,
} from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';
import { debugLog } from '@/lib/debug-log';
import {
  BROWSER_TAB_ORIGIN,
  openLiveTabLocal,
  type LiveTabLocalChannel,
  type LiveTabLocalDeps,
  type LiveTabLocalKind,
} from '@/lib/live-tab/live-tab-local-binding';
import { liveTabSaveStatusSource } from '@/lib/live-tab/live-tab-save-status';
import { offlinePdfStateRead, offlineSavePdfState } from '@/lib/offline/offline-pdf-documents';
import { PdfStoredFiles } from './pdf-document-bus';
import type { BindPdfLiveChanges } from './pdf-live-binding';

const TAG = '[pdf]';

/** The channel a PDF document's browser tabs pass each change on. */
export const PDF_DOCUMENT_CHANNEL = 'livedoc-pdf-document';

const PDF_LOCAL_TAB: LiveTabLocalKind = {
  tag: TAG,
  channel: PDF_DOCUMENT_CHANNEL,
  saveMs: PDF_LOCAL_SAVE_MS,
  retryMs: PDF_LOCAL_SAVE_RETRY_MS,
  load: (updates) => PdfLiveChanges.load(updates),
};

/** What a browser tab that replaced a PDF's stored file here tells the others, on the PDF's channel. */
export type PdfReplacedNotice = { documentId: string; tabId: string; replaced: BlobKey };

const isReplacedNotice = (data: unknown, documentId: string, tabId: string): boolean => {
  const notice = data as Partial<PdfReplacedNotice> | null;
  return (
    notice?.documentId === documentId &&
    notice.tabId === tabId &&
    typeof notice.replaced === 'string'
  );
};

const defaultChannel = (): LiveTabLocalChannel | null =>
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(PDF_DOCUMENT_CHANNEL);

// This Browser has no connection to lose.
const ALWAYS_THERE = { get: () => true, subscribe: () => () => {} };
const never = () => () => {};

export type PdfLocalBindingDeps = {
  documentId: string;
  tabId: string;
  // The record's own doors, the channel and the delays, unless a test hands others.
  load?: LiveTabLocalDeps['load'];
  save?: LiveTabLocalDeps['save'];
  channel?: LiveTabLocalDeps['channel'];
  /** Where another browser tab's replacement of the stored file is heard: the PDF's channel unless a test hands one. */
  notices?: () => LiveTabLocalChannel | null;
  saveDelayMs?: number;
  retryDelayMs?: number;
};

/** The binding of one PDF tab's surface to its document's offline record. */
export const pdfLocalBinding =
  (deps: PdfLocalBindingDeps): BindPdfLiveChanges =>
  async (read) => {
    const { documentId, tabId } = deps;
    // The stored file replaced: told once, however it is heard.
    const movedListeners = new Set<() => void>();
    let moved = false;
    const tellMoved = () => {
      if (moved) return;
      moved = true;
      debugLog(`${TAG} stored-file-moved-here tab=${tabId}`);
      for (const listener of [...movedListeners]) listener();
    };
    // What the record is known to hold: what was read, what this tab saved, and what another tab passed on, which
    // that tab saves. What the doc holds beyond it is this tab's own unsaved changes.
    let loaded: Uint8Array | null = null;
    let held: Y.Doc | null = null;
    const load = deps.load ?? (async () => (await offlinePdfStateRead(documentId, tabId)).update);
    const save =
      deps.save ??
      ((update: Uint8Array) =>
        offlineSavePdfState(documentId, tabId, update, Date.now(), read.storedFile));
    const binding = await openLiveTabLocal(PDF_LOCAL_TAB, {
      documentId,
      tabId,
      // A This Browser document has one person, its owner.
      canEdit: true,
      // Read again as it binds: another browser tab may have saved since the surface read the state.
      load: async () => (loaded = await load()),
      save: async (update) => {
        try {
          await save(update);
        } catch (error) {
          // Made on the file replaced: never merged, and the surface opens the new file.
          if (error instanceof ApiError && error.code === 'stored_file_changed') tellMoved();
          throw error;
        }
        if (held) Y.applyUpdate(held, update);
      },
      ...(deps.channel ? { channel: deps.channel } : {}),
      ...(deps.saveDelayMs === undefined ? {} : { saveDelayMs: deps.saveDelayMs }),
      ...(deps.retryDelayMs === undefined ? {} : { retryDelayMs: deps.retryDelayMs }),
    });
    const { saveFacts } = binding;
    held = PdfLiveChanges.load(loaded ? [loaded] : []);
    const passedOn = (update: Uint8Array, origin: unknown) => {
      if (origin === BROWSER_TAB_ORIGIN && held) Y.applyUpdate(held, update);
    };
    binding.doc.on('update', passedOn);
    const offReplaced = PdfStoredFiles.onReplaced(tabId, tellMoved);
    const notices = (deps.notices ?? defaultChannel)();
    if (notices)
      notices.onmessage = (event: MessageEvent) => {
        if (isReplacedNotice(event.data, documentId, tabId)) tellMoved();
      };
    const stop = () => {
      binding.doc.off('update', passedOn);
      offReplaced();
      notices?.close();
      movedListeners.clear();
    };
    const close = async () => {
      stop();
      binding.close();
      await binding.settled();
    };
    return {
      doc: binding.doc,
      saveStatus: liveTabSaveStatusSource(TAG, saveFacts, true, ALWAYS_THERE, debugLog),
      onRefused: never,
      onMoved: (listener) => {
        movedListeners.add(listener);
        return () => movedListeners.delete(listener);
      },
      isSaved: () => {
        const facts = saveFacts.get();
        return !facts.pending && !facts.failed;
      },
      unconfirmed: () => (held ? PdfUnconfirmed.read(held, binding.doc) : []),
      left: [],
      close: () => void close(),
      discard: close,
    };
  };
