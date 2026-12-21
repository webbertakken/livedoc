// A PDF's threads as the comments panel lists them (docs/specs/035-pdf-documents/comments.md "Anchors", "The comments
// panel", "In the file"): by page and place, each labelled by its anchor's shape and page; a file's thread whose page is
// not read yet by its page alone; a thread whose mark is gone reads "On deleted content", or "On flattened content"
// where its mark was flattened (document-tools.md "Flattening"), or "On a deleted page" where its page was deleted
// (organising-pages.md "Deleting, extracting and replacing"), and comes last. Pure.
import {
  Mark,
  MarkGroups,
  MARK_KIND_LABELS,
  PdfFileThreads,
  type PageName,
  type PdfThread,
} from '@livedoc/pdf-documents';
import { colourName } from '@/components/colour/colour-options';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { sharedComment, threadAssignee } from '@/lib/office/review/office-comments';

/** What a row whose mark is gone says (comments.md "When the mark goes"). */
export const ON_DELETED_CONTENT = 'On deleted content';

/** What a row whose page was deleted says (comments.md "When the mark goes"). */
export const ON_DELETED_PAGE = 'On a deleted page';

/** What a row whose mark was flattened says (document-tools.md "Flattening"). */
export const ON_FLATTENED_CONTENT = 'On flattened content';

/** (default) How much of a stretch's text a label quotes before an ellipsis. */
export const QUOTE_SHOWN = 40;

/** A stretch of text as a label quotes it: its spaces made one, cut at QUOTE_SHOWN with an ellipsis. */
export const quoted = (text: string): string => {
  const words = text.replace(/\s+/g, ' ').trim();
  return words.length > QUOTE_SHOWN ? `${words.slice(0, QUOTE_SHOWN)}…` : words;
};

/** A thread's anchor in words: "on 'quarterly results', page 3", "on an area, page 3", a Note's "on page 3"; an
 *  Insert text's its text's, or a Note's where it has none (comments.md "Anchors"). */
export function anchorLabel(mark: Mark, page: number): string {
  const text = Mark.isText(mark) || mark.kind === 'insert' ? mark.text.trim() : '';
  if (text) return `on '${quoted(text)}', page ${page}`;
  if (mark.kind === 'note' || mark.kind === 'insert') return `on page ${page}`;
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

/** Where a file's thread whose mark is not read yet is placed: first on its page. */
const PAGE_TOP = -1e9;

const NO_FILE_PAGES: ReadonlyMap<string, PageName> = new Map();

/**
 * The panel's rows: each thread with its mark (`marks`, by id) on a page of this PDF (`pageOf`, a page name's number
 * from 1) in page order, a file's thread whose mark is not read yet by its page (`filePages`), then those whose mark
 * or page is gone, by their first comment's time. Every mark with no thread is a bare row among them, in its place.
 */
export function pdfCommentRows(
  threads: readonly PdfThread[],
  marks: ReadonlyMap<string, Mark>,
  pageOf: (page: PageName) => number | null,
  filePages: ReadonlyMap<string, PageName> = NO_FILE_PAGES,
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
      ...(thread.comments.every(PdfFileThreads.isFiles) ? { onlyInFile: true as const } : {}),
    };
    const filePage = mark ? null : filePages.get(thread.mark);
    const unread = filePage === undefined || filePage === null ? null : pageOf(filePage);
    if (mark && page !== null)
      placed.push({
        row: {
          ...base,
          label: anchorLabel(mark, page),
          deleted: false,
          place: page,
          anchorKind: MARK_KIND_LABELS[mark.kind],
          colour: colourName(mark.colour),
        },
        at: placeOf(mark, page),
      });
    else if (unread !== null)
      placed.push({
        row: { ...base, label: `on page ${unread}`, deleted: false, place: unread },
        at: [unread, PAGE_TOP, 0],
      });
    else
      gone.push({
        ...base,
        label: '',
        deleted: true,
        // A mark, or a file's thread's page, still known whose page is not shown: the page was deleted.
        ...(thread.flattened
          ? { goneLine: ON_FLATTENED_CONTENT }
          : mark || filePage
            ? { goneLine: ON_DELETED_PAGE }
            : {}),
      });
  }
  // Every mark with no thread, as a row of its own for Marks without comments ("The comments panel"); a group once,
  // by its head (marks.md "Changing a mark": answered as one).
  const threaded = new Set(threads.map((t) => t.mark));
  const all = [...marks.values()];
  for (const mark of marks.values()) {
    const listed = !threaded.has(mark.id) && MarkGroups.head(all, mark.id) === mark.id;
    const page = listed ? pageOf(mark.page) : null;
    if (page === null) continue;
    placed.push({
      row: {
        id: mark.id,
        label: anchorLabel(mark, page),
        deleted: false,
        resolved: false,
        group: '',
        comments: [],
        bare: true,
        place: page,
        anchorKind: MARK_KIND_LABELS[mark.kind],
        colour: colourName(mark.colour),
      },
      at: placeOf(mark, page),
    });
  }
  placed.sort((a, b) => before(a.at, b.at));
  return [...placed.map((p) => p.row), ...gone];
}
