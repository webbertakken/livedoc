'use client';

// Resizing pages on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and
// resizing": Resize): an Editor's, in Editing. Pages > Resize… and the organise view's Resize open Resize pages for
// the pages selected there, or the page in view, its size that of the first page as shown; Resize gives each page
// asked a sheet and crop box of that size, centred, the content kept at its size: one undo step, said politely. Scale
// to fit scales the content with it, in the stored file ("Scaling a page's content"). A side out of a page's bounds is
// refused. On a signed file, Editing's question comes first (signing.md "Changes after
// a signature").
import { useCallback, useMemo, useState } from 'react';
import { PDF_MAX_PAGE_POINTS, PDF_MIN_PAGE_POINTS, type PageName } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PdfEditAnyway } from './pdf-edit-anyway';
import { PAGES_RESIZE } from './pdf-menus';
import { PDF_POINTS_PER_MM, pdfCropIndexes, type PdfCropScope } from './pdf-page-crop';
import { resizePdfPages } from './pdf-page-resize';
import { pagesToFit, scaleStoredPages, SCALE_SAID, type PdfScaleDeps } from './pdf-scale-pages';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

const NONE: readonly PageName[] = [];

/** What Resize pages says `(default)` (organising-pages.md "Rotating, cropping and resizing", "Errors"). */
export const PdfPageResizesCopy = {
  title: 'Resize pages',
  size: 'Size',
  custom: 'Custom',
  width: 'Width',
  height: 'Height',
  portrait: 'Portrait',
  landscape: 'Landscape',
  orientation: 'Orientation',
  content: 'Content',
  keep: 'Keep its size',
  fit: 'Scale to fit',
  kept: 'The content keeps its size, centred on the page.',
  scaled:
    "Everything on the page is scaled with it. Undo can't take this back; version history can.",
  scaledHere: "Everything on the page is scaled with it. Undo can't take this back.",
  action: 'Resize',
  resizing: 'Resizing…',
  outOfBounds: "A page's sides are 1.1 to 5,080 mm.",
  resized: (count: number, first: number) =>
    count === 1 ? `Page ${first + 1} resized.` : `${count} pages resized.`,
} as const;

/** What becomes of the content of a page resized. */
export type PdfResizeContent = 'keep' | 'fit';

/** What Resize pages is asked with: the page it was opened on, the selection, and the page's size as shown, in points. */
export type PdfResizeAsking = {
  readonly page: number;
  readonly chosen: readonly number[];
  readonly size: readonly [number, number];
};

export type PdfPageResizes = {
  readonly actions: OfficeActions;
  /** Resize pages, while it is open; null otherwise. */
  readonly asking: PdfResizeAsking | null;
  /** Editing's question on a signed file, before Resize pages opens; null otherwise. */
  readonly invalidating: string | null;
  /** What the last resize said, for the polite announcement. */
  readonly said: string;
  readonly ask: () => void;
  /** Resizes to `size` in millimetres, as shown; answers what refused it, or null once made and the dialog closed. */
  readonly resize: (
    size: readonly [number, number],
    scope: PdfCropScope,
    content?: PdfResizeContent,
  ) => Promise<string | null>;
  /** Whether Scale to fit is offered: where the stored file may be rewritten. */
  readonly fits: boolean;
  readonly editAnyway: () => void;
  readonly cancel: () => void;
};

const inBounds = (points: number) =>
  Number.isFinite(points) && points >= PDF_MIN_PAGE_POINTS && points <= PDF_MAX_PAGE_POINTS;

export function usePdfPageResizes({
  ready,
  editing,
  page,
  chosen = NONE,
  scaling = null,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // The page in view, by its index: what Resize pages acts on where no page is selected.
  page: number;
  // The pages selected in the organise view, in the live order: what Resize pages acts on where any are.
  chosen?: readonly PageName[];
  // How the stored file is rewritten, for Scale to fit; null where it may not be.
  scaling?: PdfScaleDeps | null;
}): PdfPageResizes {
  const [asking, setAsking] = useState<PdfResizeAsking | null>(null);
  const [held, setHeld] = useState<{
    readonly asking: PdfResizeAsking;
    readonly sentence: string;
  } | null>(null);
  const [said, setSaid] = useState('');

  const chosenIndexes = useMemo(() => {
    const at = new Map(ready?.pages.map(({ name }, index) => [name, index]));
    return chosen.flatMap((name) => (at.has(name) ? [at.get(name)!] : []));
  }, [ready, chosen]);

  const ask = useCallback(() => {
    if (!editing || !ready) return;
    const at = chosenIndexes[0] ?? page;
    const shown = ready.pages[at];
    if (!shown) return;
    const opening = { page: at, chosen: chosenIndexes, size: [shown.width, shown.height] as const };
    const sentence = PdfEditAnyway.asks(ready.binding.doc, ready.storedFile);
    if (sentence) setHeld({ asking: opening, sentence });
    else setAsking(opening);
  }, [editing, ready, chosenIndexes, page]);

  const resize = useCallback(
    async (
      [width, height]: readonly [number, number],
      scope: PdfCropScope,
      content: PdfResizeContent = 'keep',
    ): Promise<string | null> => {
      if (!ready || !asking) return null;
      const size = [width * PDF_POINTS_PER_MM, height * PDF_POINTS_PER_MM] as const;
      if (!size.every(inBounds)) return PdfPageResizesCopy.outOfBounds;
      const indexes = pdfCropIndexes(scope, {
        page: asking.page,
        chosen: asking.chosen,
        count: ready.pages.length,
      }).filter((index) => ready.pages[index]);
      const reads = await ready.engine.pageBoxes(indexes);
      const done = (count: number, first: number) => {
        setAsking(null);
        if (count > 0) setSaid(PdfPageResizesCopy.resized(count, first));
        return null;
      };
      if (content === 'fit' && scaling) {
        const scaled = pagesToFit(ready.pages, indexes, reads, size);
        if (scaled.length === 0) return done(0, 0);
        const outcome = await scaleStoredPages(scaling, scaled);
        if (outcome !== 'scaled') return SCALE_SAID[outcome];
        debugLog(`[pdf] pages op=resize-fit count=${scaled.length}`);
        track('Pdf', 'Changed', 'Pages.Scaled');
        return done(scaled.length, scaled[0]!.page);
      }
      const count = resizePdfPages(
        { doc: ready.binding.doc, undo: ready.undo },
        indexes.map((index) => ready.pages[index]!),
        reads,
        size,
      );
      return done(count, indexes[0]!);
    },
    [ready, asking, scaling],
  );

  const actions: OfficeActions = useMemo(
    () => (editing && ready?.pages[page] ? { [PAGES_RESIZE]: { run: ask } } : {}),
    [editing, ready, page, ask],
  );

  const editAnyway = useCallback(() => {
    if (!held || !ready) return;
    PdfEditAnyway.keep(ready.storedFile);
    setHeld(null);
    setAsking(held.asking);
  }, [held, ready]);

  const cancel = useCallback(() => {
    setHeld(null);
    setAsking(null);
  }, []);

  return {
    actions,
    asking: editing ? asking : null,
    invalidating: held?.sentence ?? null,
    said,
    ask,
    resize,
    fits: scaling !== null,
    editAnyway,
    cancel,
  };
}
