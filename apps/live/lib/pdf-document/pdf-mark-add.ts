// A mark made here written into the live changes (docs/specs/035-pdf-documents/marks.md "Making a mark"): one change,
// naming the stored file the first time anything is changed (live-editing-and-storage.md "The layout"), refused past
// the document's limits.
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges, type Mark, type PdfLimitRefusal } from '@livedoc/pdf-documents';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** The stored file the live changes are on: its blob and its pages. */
export type PdfStoredFile = { blob: BlobKey; pages: number };

/** `mark` added as one change; the limit it would pass where it is refused, else null. */
export function addMadeMark(doc: Y.Doc, stored: PdfStoredFile, mark: Mark): PdfLimitRefusal | null {
  let refusal: PdfLimitRefusal | null = null;
  doc.transact(() => {
    if (!PdfLiveChanges.stored(doc)) PdfLiveChanges.setStored(doc, stored, PDF_LOCAL_ORIGIN);
    refusal = PdfLiveChanges.addMark(doc, mark, PDF_LOCAL_ORIGIN);
  }, PDF_LOCAL_ORIGIN);
  return refusal;
}
