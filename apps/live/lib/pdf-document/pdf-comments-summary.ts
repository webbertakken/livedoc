// A PDF's comments summary as this browser words it (docs/specs/035-pdf-documents/comments.md "Summary"): the panel's
// threads by page, marks without comments left out, each thread headed by its mark's kind and the whole text it covers,
// its state, and each comment's author and time (the asker's own; none for a comment the file gives no date), then its
// words. The package writes it as `.txt` and as a PDF. Pure.
import { downloadFileName } from '@livedoc/office-packages';
import {
  Mark,
  MARK_KIND_LABELS,
  type CommentsSummary,
  type PageInfo,
  type SummarySection,
  type SummaryThread,
} from '@livedoc/pdf-documents';
import type { Comment } from '@livedoc/document';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { hasKnownTime } from '@/lib/relative-time';
import { ON_DELETED_CONTENT } from './pdf-comment-rows';
import { UNTITLED_PDF } from './open-pdf-file';

/** Said where a summary cannot be made (comments.md "Summary"). */
export const SUMMARY_FAILED_COPY = 'The comments summary couldn’t be made.';
/** A thread whose mark is not read yet, or gone: named as a comment. */
const NO_KIND = 'Comment';

export type SummaryContext = {
  readonly documentName: string;
  /** The live marks, by id: a thread's head names its mark's whole text. */
  readonly marks: ReadonlyMap<string, Mark>;
  readonly pages: readonly PageInfo[];
  /** A comment's time in the asker's own language and time zone. */
  readonly when: (at: number) => string;
};

/** The asker's date and time: "12 Nov 2026, 14:02" in their language (comments.md "Summary", (default)). */
export const summaryTime = (at: number): string =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(at);

const headOf = (row: ReviewThreadRow, mark: Mark | undefined): string => {
  if (!mark || row.deleted) return NO_KIND;
  const kind = MARK_KIND_LABELS[mark.kind];
  const text = Mark.isText(mark) ? mark.text.replace(/\s+/g, ' ').trim() : '';
  return text ? `${kind} on '${text}'` : kind;
};

const authorOf = (comment: Comment & { fromFile?: true }): string => {
  if (!comment.fromFile) return comment.authorName;
  return comment.authorName ? `${comment.authorName} (from the file)` : 'From the file';
};

function threadOf(row: ReviewThreadRow, context: SummaryContext): SummaryThread {
  return {
    head: headOf(row, context.marks.get(row.id)),
    state: row.resolved ? 'Resolved' : 'Open',
    comments: row.comments.map((comment) => ({
      byline: hasKnownTime(comment.createdAt)
        ? `${authorOf(comment)} · ${context.when(comment.createdAt)}`
        : authorOf(comment),
      words: comment.text,
    })),
  };
}

const headingOf = (place: number, pages: readonly PageInfo[]): string => {
  const label = pages[place - 1]?.label;
  return label && label !== String(place) ? `Page ${place} (${label})` : `Page ${place}`;
};

/** The summary of `rows` (the panel's, in its page order): a section a page, those whose mark is gone last. */
export function pdfCommentsSummary(
  rows: readonly ReviewThreadRow[],
  context: SummaryContext,
): CommentsSummary {
  const threads = rows.filter((row) => !row.bare);
  const byPage = new Map<string, SummaryThread[]>();
  const sorted = [
    ...threads.filter((row) => !row.deleted && row.place !== undefined),
    ...threads.filter((row) => row.deleted || row.place === undefined),
  ];
  for (const row of sorted) {
    const heading =
      row.deleted || row.place === undefined
        ? (row.goneLine ?? ON_DELETED_CONTENT)
        : headingOf(row.place, context.pages);
    const list = byPage.get(heading);
    if (list) list.push(threadOf(row, context));
    else byPage.set(heading, [threadOf(row, context)]);
  }
  const sections: SummarySection[] = [...byPage].map(([heading, each]) => ({
    heading,
    threads: each,
  }));
  const count = threads.length;
  return {
    title: `Comments on ${context.documentName.trim() || UNTITLED_PDF}`,
    count: count === 1 ? '1 comment thread' : `${count} comment threads`,
    sections,
  };
}

/** The threads a print's summary holds: those on the pages printed (by index), every one where all are (null). */
export function summaryRowsOn(
  rows: readonly ReviewThreadRow[],
  printed: readonly number[] | null,
): ReviewThreadRow[] {
  const threads = rows.filter((row) => !row.bare);
  if (printed === null) return threads;
  const places = new Set(printed.map((index) => index + 1));
  return threads.filter((row) => !row.deleted && row.place !== undefined && places.has(row.place));
}

/** "Q3 report comments.pdf" (comments.md "Summary"). */
export const summaryFileName = (documentName: string, extension: 'pdf' | 'txt'): string =>
  downloadFileName(`${documentName.trim() || UNTITLED_PDF} comments`, extension, UNTITLED_PDF);
