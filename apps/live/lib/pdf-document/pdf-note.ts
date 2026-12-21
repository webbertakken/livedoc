// A Note (docs/specs/035-pdf-documents/marks.md "Making a mark"; comments.md "Anchors"): its glyph placed by a press,
// `PDF_NOTE_SIZE_PT` square, its top left at the press and held on the page as it reads, standing at the page's turn
// (marks.md "On a page the file turns"), in the comment colour; made with its thread begun, its words the first
// comment, in one change, one step of the person's undo (`MadeMarks.note`).
import type * as Y from 'yjs';
import type { OfficeComment } from '@livedoc/document';
import {
  MadeMarks,
  type MarkBy,
  type MarkWhere,
  type NoteMade,
  type PageReading,
  type PagePoint,
} from '@livedoc/pdf-documents';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** The Note and its thread, or why neither was made. */
export function addNote(
  doc: Y.Doc,
  where: MarkWhere & { reading: PageReading },
  at: PagePoint,
  by: MarkBy,
  comment: OfficeComment,
): NoteMade {
  return MadeMarks.note(doc, where, at, by, comment, PDF_LOCAL_ORIGIN);
}
