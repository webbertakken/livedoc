// The stored room of a PDF document in This Browser (docs/specs/035-pdf-documents/live-editing-and-storage.md
// "Flattening here replaces the stored file"): what a replacement asks of the room, done in this browser. The new
// file's bytes are kept here under their key; the ask replaces the file in the offline record in one transaction;
// replaced, the old file's parting copies and bytes go, and every surface on the PDF, here and in the browser's other
// tabs, opens the new file. A refusal is told on its own, as the room tells one.
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import { debugLog } from '@/lib/debug-log';
import {
  partingKeys,
  partingStorage,
  type PartingStorage,
} from '@/lib/live-tab/live-tab-parting-keys';
import type { LiveTabLocalChannel } from '@/lib/live-tab/live-tab-local-binding';
import type { LocalBlobs } from '@/lib/blob-store/local-blobs';
import { thisBrowserBlobs } from '@/lib/offline/offline-blobs';
import { offlineReplacePdfStoredFile } from '@/lib/offline/offline-pdf-documents';
import { PdfStoredFiles } from './pdf-document-bus';
import { PDF_DOCUMENT_CHANNEL, type PdfReplacedNotice } from './pdf-local-binding';
import type { PdfStoredRoom } from '@livedoc/pdf-documents';

export type PdfLocalStoredRoomDeps = {
  documentId: string;
  // The browser's own doors unless a test hands others.
  blobs?: () => Pick<LocalBlobs, 'keepForDocument' | 'forgetUnnamed'>;
  replace?: typeof offlineReplacePdfStoredFile;
  storage?: PartingStorage | null;
  channel?: () => Pick<LiveTabLocalChannel, 'postMessage' | 'close'> | null;
};

const defaultChannel = () =>
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(PDF_DOCUMENT_CHANNEL);

/** A replacement's room for a PDF document kept in this browser. */
export function pdfLocalStoredRoom(deps: PdfLocalStoredRoomDeps): PdfStoredRoom {
  const { documentId } = deps;
  const blobs = deps.blobs ?? thisBrowserBlobs;
  const replace = deps.replace ?? offlineReplacePdfStoredFile;
  const refusals = new Set<(refusal: PdfReplacementRefusalName) => void>();
  return {
    store: (key, bytes) => blobs().keepForDocument(key, bytes),
    ask: async (asking) => {
      const { tabId, from, blob, size, pages, at, reason } = asking;
      let outcome: Awaited<ReturnType<typeof replace>>;
      try {
        outcome = await replace(documentId, { tabId, from, blob, size, pages, at });
      } catch (error) {
        debugLog(`[pdf] replacement-refused name=unwritten tab=${tabId}`, String(error));
        return false;
      }
      if (outcome !== 'replaced') {
        debugLog(`[pdf] replacement-refused name=${outcome} tab=${tabId}`);
        for (const listener of [...refusals]) listener(outcome);
        return false;
      }
      debugLog(
        `[pdf] stored-file-replaced-here reason=${reason} from=${from.slice(0, 8)} to=${blob.slice(0, 8)}`,
      );
      // What a page left of the old file goes with it: joined, it would be merged into the new file's changes.
      const storage = deps.storage === undefined ? partingStorage() : deps.storage;
      if (storage)
        for (const key of partingKeys(storage, documentId, tabId)) storage.removeItem(key);
      PdfStoredFiles.replaced(tabId);
      const channel = (deps.channel ?? defaultChannel)();
      channel?.postMessage({ documentId, tabId, replaced: blob } satisfies PdfReplacedNotice);
      channel?.close();
      // This Browser keeps one stored file a tab: the old bytes go unless another document here names them.
      await blobs()
        .forgetUnnamed([from])
        .catch((error: unknown) =>
          debugLog(`[pdf] replacement-forget-failed tab=${tabId}`, String(error)),
        );
      return true;
    },
    onRefused: (listener) => {
      refusals.add(listener);
      return () => refusals.delete(listener);
    },
    log: debugLog,
  };
}
