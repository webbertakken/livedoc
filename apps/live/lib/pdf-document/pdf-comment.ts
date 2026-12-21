// Commenting on selected text (docs/specs/035-pdf-documents/comments.md "Anchors"): a highlight in the comment colour
// over the selection and its thread begun, in one change, one step of the person's undo (`MadeMarks.commented`). The
// thread is kept by the mark's id ("How a thread is kept"); its later replies, edits and resolving are never a step of
// anyone's undo.
import type * as Y from 'yjs';
import type { OfficeComment } from '@livedoc/document';
import {
  MadeMarks,
  type MarkBy,
  type MarkWhere,
  type TextMarkMade,
  type TextSelection,
} from '@livedoc/pdf-documents';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** The origin a thread's replies, edits, resolving and reactions are made with: no undo tracks it. */
export const PDF_THREADS_ORIGIN = 'pdf-threads';

/** The highlight and its thread, or why neither was made. */
export function addCommentedHighlight(
  doc: Y.Doc,
  where: MarkWhere,
  selection: TextSelection,
  by: MarkBy,
  comment: OfficeComment,
): TextMarkMade {
  return MadeMarks.commented(doc, where, selection, by, comment, PDF_LOCAL_ORIGIN);
}
