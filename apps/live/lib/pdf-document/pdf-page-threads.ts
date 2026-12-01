// A page's threads as its marks show them (docs/specs/035-pdf-documents/comments.md "Anchors"): each open thread's
// comment count beside its mark, the selected thread's mark drawn stronger, and a press on a mark with a thread
// opening it, for anyone who reads the PDF. Pure.
import { MarkHit, type Mark, type PagePoint } from '@livedoc/pdf-documents';
import type { PdfThread } from '@livedoc/pdf-documents';

/** What a page is told of the threads: each open one's comment count by mark id, the one selected, how to open one. */
export type PdfPageThreads = {
  readonly counts: ReadonlyMap<string, number>;
  readonly selected: string | null;
  readonly open: (mark: string) => void;
};

/** Each open thread's comment count, by its mark's id. */
export const openThreadCounts = (threads: readonly PdfThread[]): ReadonlyMap<string, number> =>
  new Map(threads.filter((t) => !t.resolved).map((t) => [t.mark, t.comments.length]));

/** The mark with an open thread a press at `at` reaches within `reach` points, or null. */
export const threadAt = (
  marks: readonly Mark[],
  counts: ReadonlyMap<string, number>,
  at: PagePoint,
  reach: number,
): Mark | null =>
  MarkHit.at(
    marks.filter((mark) => counts.has(mark.id)),
    at,
    reach,
  );
