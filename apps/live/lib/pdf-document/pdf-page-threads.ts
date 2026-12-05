// A page's threads as its marks show them (docs/specs/035-pdf-documents/comments.md "Anchors"): each open thread's
// comment count beside its mark, the selected thread's mark drawn stronger, and a press on a mark opening its thread
// for anyone who reads the PDF, or its draft on any mark for one who comments. Pure.
import { MarkHit, type Mark, type MarkShape, type PagePoint } from '@livedoc/pdf-documents';
import { INSERT_LOOK } from './pdf-insert-text';
import { NOTE_LOOK, placeNote } from './pdf-note';
import type { TextMarkLook } from './pdf-text-mark';
import type { PdfThreadDraft } from './usePdfThreads';
import type { PdfThread } from '@livedoc/pdf-documents';

/** What a page is told of the threads: each open one's comment count by mark id, the one selected, whether a press
 *  on any mark opens its draft, and what a press with Select in hand tells them (a mark, or none). */
export type PdfPageThreads = {
  readonly counts: ReadonlyMap<string, number>;
  readonly selected: string | null;
  readonly commenting: boolean;
  readonly press: (mark: string | null) => void;
  /** A Note or an Insert text being written: its page's index and its glyph as it shows until it is sent; null for
   *  none. */
  readonly placed: PdfPlacedDraft | null;
};

/**
 * A placed mark's draft as its page shows it: its shape where it will be placed, in its first look, and the turn it will
 * stand at on a page the file turns (marks.md "On a page the file turns").
 */
export type PdfPlacedDraft = TextMarkLook & {
  readonly page: number;
  readonly shape: MarkShape;
  readonly turn?: number;
};

/** Where a Note's or an Insert text's draft shows its glyph (marks.md "Making a mark"); null for any other draft. */
export function placedDraftOf(draft: PdfThreadDraft | null): PdfPlacedDraft | null {
  if (draft && 'at' in draft) {
    const { rect, turn } = placeNote(draft.at, draft.reading);
    return {
      page: draft.page,
      shape: { kind: 'note', rect, colour: NOTE_LOOK.colour },
      ...(turn ? { turn } : {}),
      ...NOTE_LOOK,
    };
  }
  if (draft && 'insert' in draft)
    return {
      page: draft.page,
      shape: { kind: 'insert', rect: draft.insert.rect },
      ...(draft.insert.turn ? { turn: draft.insert.turn } : {}),
      ...INSERT_LOOK,
    };
  return null;
}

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
