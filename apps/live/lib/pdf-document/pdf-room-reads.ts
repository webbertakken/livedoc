// How a cloud PDF document is read (docs/specs/035-pdf-documents/live-editing-and-storage.md "Storage"): its live
// changes from its room, always asked of LiveDoc first, which says what the person may read, so a kept key opens
// nothing by itself; and its stored file from this browser when it was kept here once read whole, with no request
// for the bytes, else from LiveDoc's blob store, and then kept here. Apart from This Browser's reads (pdf-home.ts), whose
// code the first pages of a cloud PDF never load (performance.md "The first pages").
import type { BlobKey } from '@livedoc/document';
import { apiReadBlob } from '@/lib/api/files';
import { apiLoadPdfState, type PdfDocumentScope, type PdfStateRead } from '@/lib/api/pdf-documents';
import type { LocalBlobs } from '@/lib/blob-store/local-blobs';
import { debugLog } from '@/lib/debug-log';
import { thisBrowserBlobs } from '@/lib/offline/offline-blobs';

/** What a surface reads of its PDF: the live changes with the stored file they are on, and that file's bytes. */
export type PdfReads = {
  readonly loadState: (scope: PdfDocumentScope) => Promise<PdfStateRead>;
  readonly readBlob: (scope: PdfDocumentScope, key: BlobKey) => Promise<Uint8Array<ArrayBuffer>>;
};

/** A read of a cloud document's file that asks this browser first, and keeps here what LiveDoc sent. */
export const keptBlobRead =
  (
    read: PdfReads['readBlob'],
    blobs: () => Pick<LocalBlobs, 'readKept' | 'keepRead'>,
  ): PdfReads['readBlob'] =>
  async (scope, key) => {
    const kept = await blobs().readKept(key);
    if (kept) {
      debugLog(`[pdf] kept-read bytes=${kept.byteLength}`);
      return kept;
    }
    const bytes = await read(scope, key);
    // Kept for the next open, before the bytes are handed on: the engine's worker takes the buffer itself, and a
    // copy to keep meanwhile would hold a large file twice in memory.
    await blobs().keepRead(key, bytes);
    return bytes;
  };

export const PDF_ROOM_READS: PdfReads = {
  loadState: apiLoadPdfState,
  readBlob: keptBlobRead(apiReadBlob, thisBrowserBlobs),
};
