// A PDF document's live changes in This Browser (docs/specs/035-pdf-documents/live-editing-and-storage.md "A PDF
// document in This Browser"): each PDF tab's whole live changes ride its document's offline record, so a sync, a Take
// Offline, a duplicate and the local Trash carry them as they carry everything else on the record. A save merges into
// what is stored in one transaction, so another browser tab's saves are never undone. The file is not here: the tab
// names it by key and size. Flattening here replaces that file in one transaction ("Flattening here replaces the
// stored file"), and a save made on the file replaced is refused.
import * as Y from 'yjs';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import { pdfTabOf, type BlobKey } from '@livedoc/document';
import { PdfLiveChanges, PdfStoredReplacement } from '@livedoc/pdf-documents';
import { ApiError } from '../api/core';
import type { PdfStateRead } from '../api/pdf-documents';
import { joinPartingCopies } from '../live-tab/live-tab-parting';
import type { PartingStorage } from '../live-tab/live-tab-parting-keys';
import {
  offlineGetRecord,
  offlineUpdateRecord,
  serializeOfflineWrite,
  type OfflineDocumentRecord,
  type OfflinePdfDocumentState,
} from './offline-store';

const gone = (action: string) => new ApiError(action, 404, 'pdf_not_found');

// The record's PDF tab, as the room answers a tab that is no PDF tab of the document.
function pdfTabIn(rec: OfflineDocumentRecord | null | undefined, tabId: string, action: string) {
  const file =
    rec && rec.trashedAt === undefined ? pdfTabOf(rec.tabs.find((t) => t.id === tabId)) : null;
  if (!file) throw gone(action);
  return file;
}

/**
 * The tab's live changes as a read of them answers: the update, its state vector, and the stored file they are on,
 * which is the tab's own until a change names one.
 */
export async function offlinePdfStateRead(
  documentId: string,
  tabId: string,
): Promise<PdfStateRead> {
  const rec = await offlineGetRecord(documentId);
  const file = pdfTabIn(rec, tabId, 'PDF state');
  const state = rec?.pdfDocuments?.find((t) => t.tabId === tabId)?.state;
  const update = PdfLiveChanges.merge(state ? [state] : []);
  const named = PdfLiveChanges.stored(PdfLiveChanges.load([update]));
  return {
    update,
    stateVector: PdfLiveChanges.stateVectorOf(update),
    storedFile: named?.blob ?? file.blob,
  };
}

// The tab's stored live changes, and the file they stand on: the one they name, or the tab's own.
function storedOf(rec: OfflineDocumentRecord, tabId: string, file: { blob: BlobKey }) {
  const state = rec.pdfDocuments?.find((t) => t.tabId === tabId)?.state ?? null;
  const named = state ? PdfLiveChanges.stored(PdfLiveChanges.load([state])) : null;
  return { state, on: named?.blob ?? file.blob };
}

const sameBytes = (a: Uint8Array | null, b: Uint8Array | null) =>
  a === b || (a !== null && b !== null && a.length === b.length && a.every((v, i) => v === b[i]));

/**
 * Merge `update` into the tab's stored live changes. Made `on` a stored file the tab no longer stands on, it is
 * refused as `stored_file_changed`: it is never merged into another file's changes.
 */
export function offlineSavePdfState(
  documentId: string,
  tabId: string,
  update: Uint8Array,
  now = Date.now(),
  on?: BlobKey,
): Promise<void> {
  return serializeOfflineWrite(() =>
    offlineUpdateRecord(documentId, (rec) => {
      const file = pdfTabIn(rec, tabId, 'PDF save');
      if (on !== undefined && storedOf(rec!, tabId, file).on !== on)
        throw new ApiError('PDF save', 409, 'stored_file_changed');
      const states = rec!.pdfDocuments ?? [];
      const stored = states.find((t) => t.tabId === tabId);
      const next: OfflinePdfDocumentState = {
        tabId,
        state: stored ? Y.mergeUpdates([stored.state, update]) : update,
        savedAt: now,
      };
      // The document is saved now: the Explorer's Modified, and a sync running meanwhile, see the change.
      return {
        ...rec!,
        savedAt: now,
        pdfDocuments: [...states.filter((t) => t.tabId !== tabId), next],
      };
    }),
  );
}

/** A replacement of a tab's stored file, as a surface in this browser asks it. */
export type OfflinePdfReplacement = {
  tabId: string;
  from: BlobKey;
  blob: BlobKey;
  size: number;
  pages: number;
  /** The fingerprint of the live changes the new file holds. */
  at: string;
};

/**
 * Make `blob`, kept in this browser already, the tab's stored file, its live changes holding only the threads, in one
 * transaction (live-editing-and-storage.md "Flattening here replaces the stored file"). Refused, changing nothing, when
 * the tab stands on another file than `from`, or its live changes are not those the new file holds; a record or tab
 * gone rejects as `pdf_not_found`.
 */
export function offlineReplacePdfStoredFile(
  documentId: string,
  asked: OfflinePdfReplacement,
  now = Date.now(),
): Promise<'replaced' | PdfReplacementRefusalName> {
  const { tabId } = asked;
  return serializeOfflineWrite(async () => {
    // The fingerprint is asked outside the transaction, which cannot wait on it: the transaction then checks that
    // the state fingerprinted is the one still stored.
    const read = await offlineGetRecord(documentId);
    const before = storedOf(read!, tabId, pdfTabIn(read, tabId, 'PDF replace'));
    if (before.on !== asked.from) return 'stored_file_changed';
    const doc = PdfLiveChanges.load(before.state ? [before.state] : []);
    if ((await PdfLiveChanges.fingerprint(doc)) !== asked.at) return 'live_changes_moved';
    const state = PdfLiveChanges.encode(PdfStoredReplacement.stateOn(doc, asked));
    let outcome: 'replaced' | PdfReplacementRefusalName = 'replaced';
    await offlineUpdateRecord(documentId, (rec) => {
      const file = pdfTabIn(rec, tabId, 'PDF replace');
      const stored = storedOf(rec!, tabId, file);
      if (stored.on !== asked.from) outcome = 'stored_file_changed';
      else if (!sameBytes(stored.state, before.state)) outcome = 'live_changes_moved';
      if (outcome !== 'replaced') return undefined;
      const { blob, size } = asked;
      return {
        ...rec!,
        savedAt: now,
        tabs: rec!.tabs.map((tab) => (tab.id === tabId ? { ...tab, blob, size } : tab)),
        pdfDocuments: [
          ...(rec!.pdfDocuments ?? []).filter((t) => t.tabId !== tabId),
          { tabId, state, savedAt: now },
        ],
      };
    });
    return outcome;
  });
}

/**
 * Join what a closing page left of each PDF tab to the record ("A page's last moment"), as the tab's next open
 * would. Answers how many joined.
 */
export async function offlineJoinPdfPartingCopies(
  rec: Pick<OfflineDocumentRecord, 'id' | 'tabs'>,
  storage: PartingStorage | null,
): Promise<number> {
  let joined = 0;
  for (const tab of rec.tabs) {
    if (!pdfTabOf(tab)) continue;
    joined += await joinPartingCopies(
      storage,
      { documentId: rec.id, tabId: tab.id, tag: '[pdf]' },
      (update) => offlineSavePdfState(rec.id, tab.id, update),
    );
  }
  return joined;
}
