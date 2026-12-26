// A copy of a file its comments were taken out of (docs/specs/035-pdf-documents/files-print-and-sync.md "Taken out of
// the file"), and what refuses one: the file written still said a comment that was to be gone.
export const COMMENTS_LEFT = 'comments-left';
export type CommentsLeft = typeof COMMENTS_LEFT;

/** What was made; null where nothing was, by name or not. */
export const madeWithout = <Made extends object>(
  answer: Made | CommentsLeft | null,
): Made | null => (answer === COMMENTS_LEFT ? null : answer);
