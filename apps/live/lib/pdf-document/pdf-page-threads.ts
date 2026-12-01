// A page's threads as its marks show them (docs/specs/035-pdf-documents/comments.md "Anchors"): each open thread's
// comment count beside its mark, the selected thread's mark drawn stronger, and a press on a mark opening its thread
// for anyone who reads the PDF, or its draft on any mark for one who comments. Pure.
import { MarkHit, type Mark, type PagePoint } from '@livedoc/pdf-documents';
import type { PdfThread } from '@livedoc/pdf-documents';

/** What a page is told of the threads: each open one's comment count by mark id, the one selected, whether a press
 *  on any mark opens its draft, and what a press with Select in hand tells them (a mark, or none). */
export type PdfPageThreads = {
  readonly counts: ReadonlyMap<string, number>;
  readonly selected: string | null;
  readonly commenting: boolean;
  readonly press: (mark: string | null) => void;
};

/** Each open thread's comment count, by its mark's id. */
export const openThreadCounts = (threads: readonly PdfThread[]): ReadonlyMap<string, number> =>
  new Map(threads.filter((t) => !t.resolved).map((t) => [t.mark, t.comments.length]));

/** The mark a press at `at` reaches within `reach` points: any mark for one who comments, else one with an open
 *  thread; null where none. */
export const pressedMark = (
  marks: readonly Mark[],
  counts: ReadonlyMap<string, number>,
  commenting: boolean,
  at: PagePoint,
  reach: number,
): Mark | null =>
  MarkHit.at(commenting ? marks : marks.filter((mark) => counts.has(mark.id)), at, reach);
