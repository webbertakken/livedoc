// Pages moved (docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating", "Together"): the pages named
// set to ranks between the pages either side of the gap they land in, several in their own order, as one change and
// one undo step made at the first page moved. A page keeps everything on it: its marks, threads, fields and links are
// keyed by its name, which a move never changes. A page label range whose first page moves stays at its place.
import {
  PageOrder,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PageInfo,
  type PageName,
  type PdfChange as Change,
} from '@livedoc/pdf-documents';
import type * as Y from 'yjs';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { passPdfLabelsOn } from './pdf-page-labels';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

export type PdfPagesMoving = {
  readonly doc: Y.Doc;
  readonly undo: PdfUndo | null;
  /** The stored file's pages, in its own order. */
  readonly storedPages: readonly PageName[];
  /** The pages in the live order. */
  readonly pages: readonly Pick<PageInfo, 'name'>[];
};

/**
 * What a move came to: how many pages moved, the first of them as they stood, and where it now stands, by index; null
 * where none moved.
 */
export type PdfPagesMoved = {
  readonly count: number;
  readonly name: PageName;
  readonly first: number;
} | null;

/** The changes that move the pages named `moving` to the gap `to` (0 before the first page); none where none moves. */
export function pageMoveChanges(
  doc: Y.Doc,
  storedPages: readonly PageName[],
  moving: readonly PageName[],
  to: number,
): Change[] {
  const ranked = PageOrder.ranked(storedPages, PdfLiveChanges.pagePlaces(doc));
  const ranks = PageOrder.moveRanks(ranked, moving, to);
  return [...ranks].flatMap(([page, rank]) => {
    const change = PdfChange.movePage(page, PdfLiveChanges.pageEntry(doc, page), rank);
    return change ? [change] : [];
  });
}

/** Moves the pages named `moving` to the gap `to` of the live order, as one step. */
export function movePdfPages(
  { doc, undo, storedPages, pages }: PdfPagesMoving,
  moving: readonly PageName[],
  to: number,
): PdfPagesMoved {
  const changes = pageMoveChanges(doc, storedPages, moving, to);
  const named = new Set(moving);
  const picked = pages.filter(({ name }) => named.has(name));
  if (changes.length === 0 || picked.length === 0) return null;
  const before = pages.map(({ name }) => name);
  const apply = () => {
    const made = PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
    if (made.ok)
      passPdfLabelsOn(doc, before, PdfLiveChanges.pageOrder(doc, storedPages), [...named], 'move');
    return made;
  };
  const result = undo ? undo.step({ page: picked[0]!.name }, apply) : apply();
  if (!result.ok) {
    debugLog(`[pdf] pages-refused reason=${result.refusal}`);
    return null;
  }
  debugLog(`[pdf] pages op=move count=${picked.length}`);
  track('Pdf', 'Changed', 'Pages.Moved');
  // Where the first lands: after the pages before the gap that do not move.
  const first = pages.slice(0, to).filter(({ name }) => !named.has(name)).length;
  return { count: picked.length, name: picked[0]!.name, first };
}
