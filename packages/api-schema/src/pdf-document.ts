// What a PDF document's doors say on the wire (docs/specs/035-pdf-documents/live-editing-and-storage.md "Storage").
import type { PdfStoredReason } from './room-messages';

/** The header a PDF document's state answer names its stored file in: the tab's `blob`, the key the live changes
 *  are on. A surface fetches that file before it applies anything. */
export const PDF_STORED_FILE_HEADER = 'X-Stored-File';

/**
 * A replacement of the stored file asked without a socket (live-editing-and-storage.md "Replacing the stored file",
 * Without a socket): the `pdf-stored` op's asking, the tab named by the path. `blob` is stored for the document first.
 */
export type PdfStoredRequest = {
  /** The stored file it replaces, as the tab names it now. */
  from: string;
  /** The new file's key, its SHA-256 in 64 lower-case hex characters. */
  blob: string;
  size: number;
  pages: number;
  reason: PdfStoredReason;
  /** The fingerprint of the live changes the new file holds. */
  at: string;
};

/** The stored file, once the room has made it so. */
export type PdfStoredResponse = {
  stored: { blob: string; size: number; pages: number; reason: PdfStoredReason };
};
