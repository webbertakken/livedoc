// A PDF's threads as the comments panel lists them (docs/specs/035-pdf-documents/comments.md "Anchors", "The comments
// panel"): by page and place, each labelled by its anchor's shape and page; a thread whose mark is gone reads "On
// deleted content" and comes last. Pure.
import { Mark, type PageName, type PdfThread } from '@livedoc/pdf-documents';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { sharedComment, threadAssignee } from '@/lib/office/review/office-comments';

/** What a row whose mark is gone says (comments.md "When the mark goes"). */
export const ON_DELETED_CONTENT = 'On deleted content';

/** (default) How much of a stretch's text a label quotes before an ellipsis. */
export const QUOTE_SHOWN = 40;

const quoted = (text: string): string => {
  const words = text.replace(/\s+/g, ' ').trim();
  return words.length > QUOTE_SHOWN ? `${words.slice(0, QUOTE_SHOWN)}…` : words;
};

/** A thread's anchor in words: "on 'quarterly results', page 3", "on an area, page 3", a Note's "on page 3"
 *  (comments.md "Anchors"). */
export function anchorLabel(mark: Mark, page: number): string {
  if (mark.kind === 'note') return `on page ${page}`;
  if (Mark.isText(mark) && mark.text.trim()) return `on '${quoted(mark.text)}', page ${page}`;
  return `on an area, page ${page}`;
}

/** Where a mark is, for the panel's order: its page, then from the page's top down, then from its left. */
const placeOf = (mark: Mark, page: number): readonly [number, number, number] => {
  const [left, , , top] = Mark.bounds(mark);
  return [page, -top, left];
};

const before = (a: readonly number[], b: readonly number[]): number => {
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
};

/**
 * The panel's rows: each thread with its mark (`marks`, by id) on a page of this PDF (`pageOf`, a page name's number
 * from 1) in page order, then those whose mark or page is gone, by their first comment's time.
 */
export function pdfCommentRows(
  threads: readonly PdfThread[],
  marks: ReadonlyMap<string, Mark>,
  pageOf: (page: PageName) => number | null,
): ReviewThreadRow[] {
  const placed: { row: ReviewThreadRow; at: readonly number[] }[] = [];
  const gone: ReviewThreadRow[] = [];
  for (const thread of threads) {
    const mark = marks.get(thread.mark);
    const page = mark ? pageOf(mark.page) : null;
    const base = {
      id: thread.mark,
      resolved: thread.resolved,
      group: '',
      comments: thread.comments.map(sharedComment),
      assignee: threadAssignee(thread),
    };
    if (mark && page !== null)
      placed.push({
        row: { ...base, label: anchorLabel(mark, page), deleted: false },
        at: placeOf(mark, page),
      });
    else gone.push({ ...base, label: '', deleted: true });
  }
  placed.sort((a, b) => before(a.at, b.at));
  return [...placed.map((p) => p.row), ...gone];
}
