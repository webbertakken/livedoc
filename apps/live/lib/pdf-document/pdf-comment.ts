// Commenting on selected text (docs/specs/035-pdf-documents/comments.md "Anchors"): a highlight in the comment colour
// over the selection and its thread begun, in one change, one step of the person's undo. The thread is kept by the
// mark's id ("How a thread is kept"); its later replies, edits and resolving are never a step of anyone's undo.
import type * as Y from 'yjs';
import type { BlobKey, OfficeComment } from '@livedoc/document';
import { PdfThreads, type PageName, type TextSelection } from '@livedoc/pdf-documents';
import {
  addTextMark,
  TEXT_MARK_LOOKS,
  type TextMarkLook,
  type TextMarkMade,
} from './pdf-text-mark';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** (default) The comment colour: the highlight's first look, the soft yellow, as Acrobat's comment highlight is. */
export const COMMENT_LOOK: TextMarkLook = TEXT_MARK_LOOKS.highlight;

/** The origin a thread's replies, edits, resolving and reactions are made with: no undo tracks it. */
export const PDF_THREADS_ORIGIN = 'pdf-threads';

/** The highlight and its thread, or why neither was made. */
export function addCommentedHighlight(
  doc: Y.Doc,
  where: { page: PageName; stored: { blob: BlobKey; pages: number } },
  selection: TextSelection,
  by: { author: string; authorKey: string | null; now: number; id: string },
  comment: OfficeComment,
): TextMarkMade {
  let made: TextMarkMade = { ok: false, reason: 'no_text' };
  doc.transact(() => {
    made = addTextMark(doc, 'highlight', where, selection, by, COMMENT_LOOK);
    if (made.ok) PdfThreads.begin(doc, made.mark.id, comment, PDF_LOCAL_ORIGIN);
  }, PDF_LOCAL_ORIGIN);
  return made;
}
