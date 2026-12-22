// Where an open PDF document's live changes and its stored file are (docs/specs/035-pdf-documents/
// live-editing-and-storage.md "Storage", "Offline and This Browser"): the document's room and LiveDoc's blob store,
// or This Browser. The surface reads through whichever its document is in.
//
// - **The room**: pdf-room-reads.ts.
// - **This Browser**: the state is the offline record's, and the bytes are this browser's alone; bytes it no longer
//   holds are a file missing from storage.
import type { BlobKey } from '@livedoc/document';
import { sendBlob } from '@/lib/blob-store/send-blob';
import { ApiError } from '@/lib/api/core';
import type { PdfDocumentScope } from '@/lib/api/pdf-documents';
import type { LocalBlobs } from '@/lib/blob-store/local-blobs';
import { thisBrowserBlobs } from '@/lib/offline/offline-blobs';
import { offlinePdfStateRead } from '@/lib/offline/offline-pdf-documents';
import { PDF_ROOM_READS, type PdfReads } from './pdf-room-reads';

export type PdfHome = 'room' | 'this-browser';

/** A read of a This Browser document's file: this browser's bytes, or the refusal a file missing from storage is. */
export const thisBrowserBlobRead =
  (blobs: () => Pick<LocalBlobs, 'read'>): PdfReads['readBlob'] =>
  async (_scope, key) => {
    const bytes = await blobs().read(key);
    if (!bytes) throw new ApiError('file read', 404, 'blob_missing');
    return bytes;
  };

const READS: Record<PdfHome, PdfReads> = {
  room: PDF_ROOM_READS,
  'this-browser': {
    loadState: (scope) => offlinePdfStateRead(scope.documentId, scope.tabId),
    readBlob: thisBrowserBlobRead(thisBrowserBlobs),
  },
};

export const pdfReadsOf = (home: PdfHome): PdfReads => READS[home];

/**
 * Bytes a change brings, held for the document before the change names them (live-editing-and-storage.md "Storage";
 * custom-stamps.md "Placing one"): sent to LiveDoc's blob store for a document in the room, asked first so bytes its
 * owner holds go nowhere; kept in this browser for a This Browser document, named by its record once the change is.
 */
export type PdfBlobSend = (
  scope: PdfDocumentScope,
  key: BlobKey,
  bytes: Uint8Array<ArrayBuffer>,
) => Promise<void>;

const SENDS: Record<PdfHome, PdfBlobSend> = {
  room: async (scope, key, bytes) => {
    const document = { documentId: scope.documentId, shareCode: scope.shareCode };
    await sendBlob(scope.ownerId, key, bytes, { document });
  },
  'this-browser': (_scope, key, bytes) => thisBrowserBlobs().keepForDocument(key, bytes),
};

export const pdfBlobSendOf = (home: PdfHome): PdfBlobSend => SENDS[home];
