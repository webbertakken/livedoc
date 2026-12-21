'use client';

// Turning pages in the file on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping
// and resizing"): an Editor's, in Editing. Pages > Rotate ▸ Clockwise, Counterclockwise and Half turn turn the pages
// selected in the organise view, or the page in view, for everyone; each is one undo step, said politely. On a signed file, Editing's question comes first
// (signing.md "Changes after a signature").
import { useCallback, useMemo, useState } from 'react';
import type { PageName } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { PdfEditAnyway } from './pdf-edit-anyway';
import { PDF_PAGE_TURN_ITEMS, turnPdfPages } from './pdf-page-turn';
import type { PdfDocumentOpen } from './usePdfDocument';

const NONE: readonly PageName[] = [];

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;
export type PdfPageTurnBy = (typeof PDF_PAGE_TURN_ITEMS)[keyof typeof PDF_PAGE_TURN_ITEMS];

type By = PdfPageTurnBy;

const WAYS: Record<By, string> = { 90: 'clockwise', 270: 'counterclockwise', 180: 'a half turn' };

/** What a turn says `(default)` (organising-pages.md "Rotating, cropping and resizing"). */
export const PdfPageTurnsCopy = {
  turned: (count: number, first: number, by: By) =>
    `${count === 1 ? `Page ${first + 1}` : `${count} pages`} turned ${WAYS[by]}.`,
} as const;

export type PdfPageTurns = {
  readonly actions: OfficeActions;
  /** Editing's question on a signed file, before the turn; null otherwise. */
  readonly invalidating: string | null;
  /** What the last turn said, for the polite announcement. */
  readonly said: string;
  /** Turns the pages named by `by`, asking first on a signed file. */
  readonly turn: (pages: readonly PageName[], by: By) => void;
  readonly editAnyway: () => void;
  readonly cancel: () => void;
};

export function usePdfPageTurns({
  ready,
  editing,
  page,
  chosen = NONE,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // The page in view, by its index: what Pages > Rotate turns where no page is selected.
  page: number;
  // The pages selected in the organise view, in the live order: what the menu acts on where any are.
  chosen?: readonly PageName[];
}): PdfPageTurns {
  const [held, setHeld] = useState<{
    readonly pages: readonly PageName[];
    readonly by: By;
    readonly sentence: string;
  } | null>(null);
  const [said, setSaid] = useState('');

  const run = useCallback(
    (pages: readonly PageName[], by: By) => {
      if (!ready) return;
      const turned = turnPdfPages(
        { doc: ready.binding.doc, undo: ready.undo, storedTurns: ready.storedTurns },
        pages,
        by,
      );
      if (turned === 0) return;
      const first = ready.pages.findIndex(({ name }) => name === pages[0]);
      setSaid(PdfPageTurnsCopy.turned(turned, first, by));
    },
    [ready],
  );

  const turn = useCallback(
    (pages: readonly PageName[], by: By) => {
      if (!editing || !ready || pages.length === 0) return;
      const sentence = PdfEditAnyway.asks(ready.binding.doc, ready.storedFile);
      if (sentence) setHeld({ pages, by, sentence });
      else run(pages, by);
    },
    [editing, ready, run],
  );

  const actions: OfficeActions = useMemo(() => {
    const here = ready?.pages[page];
    if (!editing || !here) return {};
    return Object.fromEntries(
      Object.entries(PDF_PAGE_TURN_ITEMS).map(([item, by]) => [
        item,
        { run: () => turn(chosen.length > 0 ? chosen : [here.name], by) },
      ]),
    );
  }, [editing, ready, page, chosen, turn]);

  const editAnyway = useCallback(() => {
    if (!held || !ready) return;
    PdfEditAnyway.keep(ready.storedFile);
    setHeld(null);
    run(held.pages, held.by);
  }, [held, ready, run]);
  const cancel = useCallback(() => setHeld(null), []);

  return { actions, invalidating: held?.sentence ?? null, said, turn, editAnyway, cancel };
}
