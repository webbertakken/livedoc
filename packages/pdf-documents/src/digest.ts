// What the room knows of a PDF tab without reading its state again
// (docs/specs/035-pdf-documents/live-editing-and-storage.md "The digest"). Pure; built from a loaded state when the
// outbox drains the tab. The file's own text reaches search through the stored file's reading (search-text.ts).
import type * as Y from 'yjs';
import type { BlobKey, CollabIndexRows } from '@livedoc/document';
import { pdfCollabRows } from './collab-rows';
import { PdfLiveChanges } from './live-changes';
import { Mark } from './mark';
import { PageContent } from './page-content';
import { PageName } from './page-name';
import { PdfThreads } from './threads';
import { Watermark } from './watermark';
import { Background } from './background';
import { EmbeddedFileEntries } from './embedded-file-entry';

export type PdfDigest = {
  readonly characters: number;
  readonly words: number;
  /**
   * The pages as they stand: the stored file's, as the state names them, less those deleted, with those inserted
   * (starting-and-finding.md "Finding it": the Details view); 0 until a change names the stored file.
   */
  readonly pages: number;
  /** Always true: a PDF document has a stored file, so it is never empty. */
  readonly hasContent: boolean;
  /** The words under the marks, one line a mark. */
  readonly searchText: string;
  readonly marks: number;
  /**
   * The blobs its marks, field values, objects, pages and watermarks name (a custom stamp's picture, a Pinned file's
   * file, a picture field's picture, a picture added or drawn in another's place, the PDF an inserted page comes from,
   * the PDF or picture a replaced page takes, a watermark's or background's picture or PDF, an embedded file added), each
   * once, in order: what the tab holds
   * of the blob store besides its stored file (blob-store.md "Holds and retention").
   */
  readonly blobKeys: readonly BlobKey[];
  /** The threads' rows in the collaboration index, authors as adder keys, no team (inbox.md §2.7). */
  readonly collab: CollabIndexRows;
};

function standingPages(doc: Y.Doc): number {
  const stored = PdfLiveChanges.stored(doc)?.pages ?? 0;
  if (stored === 0) return 0;
  let pages = stored;
  for (const [name, place] of PdfLiveChanges.pagePlaces(doc)) {
    const inserted = PageName.objectNumber(name) === null;
    if (inserted && !place.deleted) pages += 1;
    else if (!inserted && place.deleted) pages -= 1;
  }
  return Math.max(pages, 0);
}

export function pdfDigest(doc: Y.Doc): PdfDigest {
  const marks = PdfLiveChanges.marks(doc);
  return {
    characters: 0,
    words: 0,
    pages: standingPages(doc),
    hasContent: true,
    searchText: marks
      .map((mark) => (Mark.isText(mark) ? mark.text : ''))
      .filter((text) => text !== '')
      .join('\n'),
    marks: marks.length,
    blobKeys: [
      ...new Set([
        ...marks.flatMap((mark) =>
          mark.kind === 'stamp' && mark.picture
            ? [mark.picture.key]
            : mark.kind === 'pinned'
              ? [mark.file.key]
              : [],
        ),
        ...PdfLiveChanges.fieldValues(doc).flatMap((value) =>
          value.picture ? [value.picture.key] : [],
        ),
        ...PdfLiveChanges.objectEdits(doc).flatMap((edit) =>
          edit.picture ? [edit.picture.key] : [],
        ),
        ...PdfLiveChanges.addedPictures(doc).map((added) => added.picture.key),
        ...[...PdfLiveChanges.pagePlaces(doc).values()].flatMap(({ from }) =>
          from && 'file' in from ? [from.file] : [],
        ),
        ...[...PdfLiveChanges.pageContents(doc).values()].map(PageContent.key),
        ...[...PdfLiveChanges.watermarks(doc).values()].flatMap((entry) => {
          const key = 'removed' in entry ? null : Watermark.blobOf(entry);
          return key ? [key] : [];
        }),
        ...[...PdfLiveChanges.backgrounds(doc).values()].flatMap((entry) => {
          const key = 'removed' in entry ? null : Background.blobOf(entry);
          return key ? [key] : [];
        }),
        ...EmbeddedFileEntries.blobsOf(PdfLiveChanges.embeddedFiles(doc)),
      ]),
    ].sort(),
    collab: pdfCollabRows(
      PdfThreads.read(doc),
      new Map(marks.map((mark) => [mark.id, mark])),
      null,
    ),
  };
}
