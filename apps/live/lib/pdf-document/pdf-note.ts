// A Note (docs/specs/035-pdf-documents/marks.md "Making a mark"; comments.md "Anchors"): its glyph placed by a press,
// `PDF_NOTE_SIZE_PT` square, its top left at the press and held on the page as it reads, standing at the page's turn
// (marks.md "On a page the file turns"), in the comment colour; made with its thread begun, its words the first
// comment, in one change, one step of the person's undo.
import type * as Y from 'yjs';
import type { BlobKey, OfficeComment } from '@livedoc/document';
import {
  Mark,
  PDF_NOTE_SIZE_PT,
  PdfLiveChanges,
  PageReading,
  PdfThreads,
  type Box,
  type PageName,
  type PagePoint,
  type PdfLimitRefusal,
} from '@livedoc/pdf-documents';
import { COMMENT_LOOK } from './pdf-comment';
import type { TextMarkLook } from './pdf-text-mark';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** (default) A Note's first look: the comment colour, at full opacity. */
export const NOTE_LOOK: TextMarkLook = { colour: COMMENT_LOOK.colour, opacity: 1 };

/**
 * Where a glyph placed by a press lies (a Note's, a Pinned file's): its top left at the press as the page reads, held on
 * the page as it reads, standing at the page's turn.
 */
export function placeNote(onPage: PagePoint, reading: PageReading): { rect: Box; turn?: number } {
  const [left, bottom, right, top] = PageReading.box(reading);
  const at = PageReading.fromPage(reading, onPage);
  const x = Math.max(left, Math.min(at.x, right - PDF_NOTE_SIZE_PT));
  const y = Math.max(bottom + PDF_NOTE_SIZE_PT, Math.min(at.y, top));
  return PageReading.placed(reading, [x, y - PDF_NOTE_SIZE_PT, x + PDF_NOTE_SIZE_PT, y]);
}

export type NoteMade =
  | { readonly ok: true; readonly mark: Mark }
  | { readonly ok: false; readonly reason: PdfLimitRefusal | 'no_note' };

/** The Note and its thread, or why neither was made. */
export function addNote(
  doc: Y.Doc,
  where: { page: PageName; stored: { blob: BlobKey; pages: number }; reading: PageReading },
  at: PagePoint,
  by: { author: string; authorKey: string | null; now: number; id: string },
  comment: OfficeComment,
): NoteMade {
  const mark = Mark.note({
    id: by.id,
    page: where.page,
    ...placeNote(at, where.reading),
    ...NOTE_LOOK,
    author: by.author,
    ...Mark.keyed(by.authorKey),
    createdAt: by.now,
  });
  if (!mark) return { ok: false, reason: 'no_note' };
  let refusal: PdfLimitRefusal | null = null;
  doc.transact(() => {
    if (!PdfLiveChanges.stored(doc)) PdfLiveChanges.setStored(doc, where.stored, PDF_LOCAL_ORIGIN);
    refusal = PdfLiveChanges.addMark(doc, mark, PDF_LOCAL_ORIGIN);
    if (!refusal) PdfThreads.begin(doc, mark.id, comment, PDF_LOCAL_ORIGIN);
  }, PDF_LOCAL_ORIGIN);
  return refusal ? { ok: false, reason: refusal } : { ok: true, mark };
}
