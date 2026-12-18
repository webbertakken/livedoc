'use client';

// Moving pages on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating",
// "Keyboard and accessibility"): an Editor's, in Editing. A thumbnail dragged to a gap moves its page there; Pages >
// Move to… asks for the page number the page in view goes to, so nothing is drag-only. Each move is one undo step, said
// politely, and the view follows the page. On a signed file, Editing's question comes first (signing.md "Changes after
// a signature"): Edit anyway goes on with the move, kept for the stored file; Cancel stops.
import { useCallback, useMemo, useState } from 'react';
import type { PageName } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { PdfEditAnyway } from './pdf-edit-anyway';
import { PAGES_MOVE } from './pdf-menus';
import { movePdfPages } from './pdf-page-move';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** What Move to… and a move say `(default)` (organising-pages.md "Keyboard and accessibility", "Errors"). */
export const PdfPageMovesCopy = {
  title: (count: number, from: number) =>
    count === 1 ? `Move page ${from + 1}` : `Move ${count} pages`,
  field: 'To page',
  action: 'Move',
  noPage: (asked: number, count: number) =>
    `There is no page ${asked}. This PDF has ${count} ${count === 1 ? 'page' : 'pages'}.`,
  moved: (count: number, first: number, total: number) => {
    const what = count === 1 ? 'Page moved' : `${count} pages moved`;
    if (first === 0) return `${what} to the start.`;
    if (first + count === total) return `${what} to the end.`;
    return `${what} to page ${first + 1}.`;
  },
} as const;

/**
 * The gap of `pages` the pages named `moving` go to so the first stands at `place` (0 the first page) once moved: just
 * after the `place`th page that stays.
 */
export function gapForPlace(
  pages: readonly { readonly name: PageName }[],
  moving: readonly PageName[],
  place: number,
): number {
  if (place <= 0) return 0;
  const named = new Set(moving);
  let staying = 0;
  for (let at = 0; at < pages.length; at += 1) {
    if (named.has(pages[at]!.name)) continue;
    staying += 1;
    if (staying === place) return at + 1;
  }
  return pages.length;
}

export type PdfPageMoves = {
  readonly actions: OfficeActions;
  /** Whether pages may be moved here: an Editor's, in Editing. */
  readonly canMove: boolean;
  /** Move to…'s question: the pages asked about and where the first stands, by index; null while closed. */
  readonly asking: { readonly pages: readonly PageName[]; readonly from: number } | null;
  /** How many pages there are, for Move to…'s field. */
  readonly count: number;
  /** Editing's question on a signed file, before the move; null otherwise. */
  readonly invalidating: string | null;
  /** What the last move said, for the polite announcement. */
  readonly said: string;
  /** Moves the pages named to the gap `to` (0 before the first page). */
  readonly move: (pages: readonly PageName[], to: number) => void;
  /** Move to…'s answer: the page number the first page goes to; the words to show where it names no page. */
  readonly moveTo: (pageNumber: number) => string | null;
  readonly editAnyway: () => void;
  readonly cancel: () => void;
};

export function usePdfPageMoves({
  ready,
  editing,
  page,
  onLanded,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // The page in view, by its index: what Move to… moves.
  page: number;
  // Keeps the view on the first page moved, wherever it lands.
  onLanded: (name: PageName) => void;
}): PdfPageMoves {
  const [asking, setAsking] = useState<PdfPageMoves['asking']>(null);
  // A move held while Editing's question is open on a signed file.
  const [held, setHeld] = useState<{
    readonly pages: readonly PageName[];
    readonly to: number;
    readonly sentence: string;
  } | null>(null);
  const [said, setSaid] = useState('');
  const canMove = editing && ready !== null && ready.pages.length > 1;

  const run = useCallback(
    (pages: readonly PageName[], to: number) => {
      if (!ready) return;
      const moved = movePdfPages(
        {
          doc: ready.binding.doc,
          undo: ready.undo,
          storedPages: ready.storedPages,
          pages: ready.pages,
        },
        pages,
        to,
      );
      if (!moved) return;
      setSaid(PdfPageMovesCopy.moved(moved.count, moved.first, ready.pages.length));
      onLanded(moved.name);
    },
    [ready, onLanded],
  );

  const move = useCallback(
    (pages: readonly PageName[], to: number) => {
      if (!canMove || !ready) return;
      const sentence = PdfEditAnyway.asks(ready.binding.doc, ready.storedFile);
      if (sentence) setHeld({ pages, to, sentence });
      else run(pages, to);
    },
    [canMove, ready, run],
  );

  const moveTo = useCallback(
    (pageNumber: number): string | null => {
      if (!ready || !asking) return null;
      const count = ready.pages.length;
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > count)
        return PdfPageMovesCopy.noPage(pageNumber, count);
      setAsking(null);
      move(asking.pages, gapForPlace(ready.pages, asking.pages, pageNumber - 1));
      return null;
    },
    [ready, asking, move],
  );

  const actions: OfficeActions = useMemo(() => {
    const here = ready?.pages[page];
    return canMove && here
      ? { [PAGES_MOVE]: { run: () => setAsking({ pages: [here.name], from: page }) } }
      : {};
  }, [canMove, ready, page]);

  const editAnyway = useCallback(() => {
    if (!held || !ready) return;
    PdfEditAnyway.keep(ready.storedFile);
    setHeld(null);
    run(held.pages, held.to);
  }, [held, ready, run]);
  const cancel = useCallback(() => {
    setAsking(null);
    setHeld(null);
  }, []);

  return {
    actions,
    canMove,
    asking,
    count: ready?.pages.length ?? 0,
    invalidating: held?.sentence ?? null,
    said,
    move,
    moveTo,
    editAnyway,
    cancel,
  };
}
