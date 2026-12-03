// A state given by whoever comments in this session (docs/specs/035-pdf-documents/comments.md "How a thread is kept":
// a thread's states): a fresh id, now, their adder key and name.
import type { PdfReviewState, PdfThreadState } from '@livedoc/pdf-documents';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';

export const stateGiven = (
  commenter: OfficeCommenter,
  state: PdfReviewState,
  at = Date.now(),
): PdfThreadState => ({
  id: crypto.randomUUID(),
  state,
  at,
  by: { name: commenter.name, key: commenter.key },
});
