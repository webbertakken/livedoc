// Pages written anew by a redaction applied or a picture cut out of their content, held against what the reader drew
// (docs/specs/035-pdf-documents/saving.md "A page written anew"): each page as the change left it, before the reader
// writes it, and as it was written, look the same. What a page loses in the writing is never lost unsaid.
import { PDF_EDIT_GUARD_SCALE, PdfEditGuard } from '../edit-guard';
import type { PageBitmap, PdfEngineLog } from '../engine-contract';
import { drawContent } from './draw-page';
import { withReaderFile, type Pdfium, type ReaderFile } from './reader-file';

/** Each page's own content as drawn before it is written, by the page's place; null where it could not be drawn. */
export type PagesDrawn = Map<number, PageBitmap | null>;

/** Notes what the page loaded as `page`, changed and not yet written, draws. */
export function noteDrawn(drawn: PagesDrawn, file: ReaderFile, index: number, page: number): void {
  drawn.set(index, drawContent(file, page, PDF_EDIT_GUARD_SCALE));
}

/** Whether every page noted draws in `written` what it drew; a page that does not is logged. */
function drawnAlike(
  pdfium: Pdfium,
  written: Uint8Array,
  password: string | null,
  drawn: PagesDrawn,
  log: PdfEngineLog,
): boolean {
  const alike = withReaderFile(pdfium, written, password, (file) =>
    [...drawn].every(([index, before]) => {
      const after = file.withPage(index, (page) => drawContent(file, page, PDF_EDIT_GUARD_SCALE));
      const share = before && after ? PdfEditGuard.differing(before, after, []) : 1;
      if (!PdfEditGuard.fails(share)) return true;
      log(`[pdf] page-lost page=${index + 1} share=${Number(share.toFixed(6))}`);
      return false;
    }),
  );
  return alike === true;
}

/** A file as the reader wrote it, and what its pages drew before. */
export type Written = { readonly bytes: Uint8Array<ArrayBuffer>; readonly drawn: PagesDrawn };

/**
 * What `write` wrote, once its pages draw what they drew before; null where it wrote nothing, `lost` where a page
 * lost some of its drawing. It writes once more before that is said: a reader just started draws a font the file lacks
 * one way in the first file it opens, and another in every file after.
 */
export function writtenAlike(
  pdfium: Pdfium,
  password: string | null,
  log: PdfEngineLog,
  write: () => Written | null,
): Uint8Array<ArrayBuffer> | 'lost' | null {
  for (const isLast of [false, true]) {
    const written = write();
    if (!written) return null;
    if (drawnAlike(pdfium, written.bytes, password, written.drawn, log)) return written.bytes;
    if (!isLast) log('[pdf] page-lost again');
  }
  return 'lost';
}
