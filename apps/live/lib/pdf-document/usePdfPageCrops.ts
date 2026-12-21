'use client';

// Cropping pages on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and
// resizing"): an Editor's, in Editing. Pages > Crop… and the organise view's Crop open Crop pages for the pages selected
// there, or the page in view, its margins those of the first page as it stands; Crop sets the box the margins leave of
// each page's sheet, or each page's white margins, and Reset gives the pages their own boxes back, each one undo step,
// said politely. Margins that leave too little of a page are refused whole. On a signed file, Editing's question
// comes first (signing.md "Changes after a signature"). The Crop tool: C takes it in hand, and a box dragged on a page
// with it opens Crop pages for that page, its margins the box's.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import {
  PAGE_BOX_KINDS,
  PageBoxes,
  PdfLiveChanges,
  type Box,
  type PageBoxKind,
  type PageMargins,
  type PageName,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { PdfEditAnyway } from './pdf-edit-anyway';
import { PAGES_CROP } from './pdf-menus';
import {
  PDF_POINTS_PER_MM,
  cropPdfPages,
  pdfCropIndexes,
  pdfMarginBoxes,
  pdfMarginsShown,
  pdfWhiteBoxes,
  resetPdfPageBoxes,
  type PdfCropScope,
} from './pdf-page-crop';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import type { PdfDocumentOpen } from './usePdfDocument';

/** The Crop tool's key (keyboard-shortcuts.md "Tools"). */
export const PDF_CROP_TOOL_KEY = 'c';

/** The Crop tool on the pages: whether it is in hand, and where a box drawn with it goes, in page space. */
export type PdfPageCropping = {
  readonly tool: PdfTextBoxTool;
  readonly onDraw: (index: number, box: Box) => void;
};

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

const NONE: readonly PageName[] = [];

const KIND_NAMES: Record<PageBoxKind, string> = {
  crop: 'Crop',
  trim: 'Trim',
  bleed: 'Bleed',
  art: 'Art',
};

const pagesSaid = (count: number, first: number) =>
  count === 1 ? `page ${first + 1}` : `${count} pages`;

/** What Crop pages says `(default)` (organising-pages.md "Rotating, cropping and resizing", "Errors"). */
export const PdfPageCropsCopy = {
  title: 'Crop pages',
  toolInHand: 'Drag a box on a page to crop it.',
  sides: { top: 'Top', bottom: 'Bottom', left: 'Left', right: 'Right' },
  unit: 'mm',
  unitSaid: 'In millimetres',
  white: 'Remove white margins',
  applyTo: 'Apply to',
  scopes: {
    page: 'This page',
    selected: 'Selected pages',
    all: 'All pages',
    odd: 'Odd pages',
    even: 'Even pages',
  } satisfies Record<PdfCropScope, string>,
  hidden: 'What is cropped off is hidden, not removed.',
  advanced: 'Advanced',
  box: 'Box',
  kinds: KIND_NAMES,
  crop: 'Crop',
  setBox: 'Set box',
  reset: 'Reset',
  notANumber: 'Margins are numbers of millimetres, 0 or more.',
  tooLittle: (page: number) => `These margins leave too little of page ${page + 1}.`,
  cropped: (count: number, first: number) =>
    count === 1 ? `Page ${first + 1} cropped.` : `${count} pages cropped.`,
  resetDone: (count: number, first: number) =>
    count === 1 ? `Page ${first + 1}'s crop reset.` : `Crop reset on ${count} pages.`,
  boxSet: (kind: PageBoxKind, count: number, first: number) =>
    `${KIND_NAMES[kind]} box set on ${pagesSaid(count, first)}.`,
} as const;

/** What Crop pages is asked with: the page it was opened on, the selection, and each box's margins, in millimetres. */
export type PdfCropAsking = {
  readonly page: number;
  readonly chosen: readonly number[];
  readonly fills: Readonly<Record<PageBoxKind, PageMargins>>;
};

/** What Crop is pressed with: margins in millimetres, as shown. */
export type PdfCropAsked = {
  readonly margins: PageMargins;
  readonly white: boolean;
  readonly kind: PageBoxKind;
  readonly scope: PdfCropScope;
};

export type PdfPageCrops = {
  readonly actions: OfficeActions;
  /** The Crop tool on the pages; null outside Editing. */
  readonly cropping: PdfPageCropping | null;
  /** What the Crop tool says while it is in hand, for the polite announcement; empty otherwise. */
  readonly toolSaid: string;
  /** C and Escape on the pages: true where one was taken. */
  readonly onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
  /** Crop pages, while it is open; null otherwise. */
  readonly asking: PdfCropAsking | null;
  /** Editing's question on a signed file, before Crop pages opens; null otherwise. */
  readonly invalidating: string | null;
  /** What the last crop said, for the polite announcement. */
  readonly said: string;
  /** Opens Crop pages on the page at `index`, or the selection, or the page in view. */
  readonly ask: (index?: number) => void;
  /** Crops as asked; answers what refused it, or null once it is made and Crop pages closed. */
  readonly crop: (asked: PdfCropAsked) => Promise<string | null>;
  /** Gives the pages `scope` reaches their own boxes back, and closes Crop pages. */
  readonly reset: (scope: PdfCropScope) => void;
  readonly editAnyway: () => void;
  readonly cancel: () => void;
};

export function usePdfPageCrops({
  ready,
  editing,
  page,
  chosen = NONE,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // The page in view, by its index: what Crop pages acts on where no page is selected.
  page: number;
  // The pages selected in the organise view, in the live order: what Crop pages acts on where any are.
  chosen?: readonly PageName[];
}): PdfPageCrops {
  const [asking, setAsking] = useState<PdfCropAsking | null>(null);
  const [held, setHeld] = useState<{
    readonly index: number;
    readonly drawn?: Box;
    readonly sentence: string;
  } | null>(null);
  const [said, setSaid] = useState('');
  // The latest ask: an answer of the engine to an earlier one is let go.
  const asked = useRef(0);

  const chosenIndexes = useMemo(() => {
    const at = new Map(ready?.pages.map(({ name }, index) => [name, index]));
    return chosen.flatMap((name) => (at.has(name) ? [at.get(name)!] : []));
  }, [ready, chosen]);

  const [tool] = useState(PdfTextBoxTool.create);
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  const hold = useCallback(
    (next: boolean) => {
      if (tool.inHand() === next) return;
      tool.set(next);
      debugLog(`[pdf] crop-tool in-hand=${next}`);
    },
    [tool],
  );
  // Leaving Editing puts the Crop tool down.
  useEffect(() => {
    if (!editing) hold(false);
  }, [editing, hold]);

  /** Opens Crop pages on the page at `index`; `drawn`, a box drawn on it, fills its crop margins. */
  const open = useCallback(
    async (index: number, drawn?: Box) => {
      if (!ready) return;
      const ask = ++asked.current;
      const [read] = await ready.engine.pageBoxes([index]);
      const shown = ready.pages[index];
      if (ask !== asked.current || !read || !shown) return;
      const live = PdfLiveChanges.pageBoxes(ready.binding.doc).get(shown.name);
      const set = drawn ? { ...live, crop: drawn } : live;
      const fills = Object.fromEntries(
        PAGE_BOX_KINDS.map((kind) => [kind, pdfMarginsShown(read, set, kind, shown.rotation)]),
      ) as Record<PageBoxKind, PageMargins>;
      setAsking({ page: index, chosen: drawn ? [] : chosenIndexes, fills });
    },
    [ready, chosenIndexes],
  );

  /** Opens Crop pages, Editing's question first on a signed file. */
  const begin = useCallback(
    (index: number, drawn?: Box) => {
      if (!ready) return;
      const sentence = PdfEditAnyway.asks(ready.binding.doc, ready.storedFile);
      if (sentence) setHeld({ index, ...(drawn ? { drawn } : {}), sentence });
      else void open(index, drawn);
    },
    [ready, open],
  );

  const onDraw = useCallback(
    (index: number, box: Box) => {
      hold(false);
      const upright: Box = [
        Math.min(box[0], box[2]),
        Math.min(box[1], box[3]),
        Math.max(box[0], box[2]),
        Math.max(box[1], box[3]),
      ];
      if (!PageBoxes.parse(upright)) return;
      begin(index, upright);
    },
    [hold, begin],
  );
  const cropping = useMemo(
    () => (editing && ready ? { tool, onDraw } : null),
    [editing, ready, tool, onDraw],
  );

  const onKey = useCallback(
    (event: KeyboardEvent<HTMLElement>): boolean => {
      if (!editing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
        return false;
      const key = event.key.toLowerCase();
      if (key === PDF_CROP_TOOL_KEY) hold(!tool.inHand());
      else if (key === 'escape' && tool.inHand()) hold(false);
      else return false;
      event.preventDefault();
      return true;
    },
    [editing, hold, tool],
  );

  const ask = useCallback(
    (index?: number) => {
      if (!editing || !ready) return;
      const at = index ?? chosenIndexes[0] ?? page;
      if (ready.pages[at]) begin(at);
    },
    [editing, ready, chosenIndexes, page, begin],
  );

  const reached = useCallback(
    (scope: PdfCropScope, from: PdfCropAsking) =>
      pdfCropIndexes(scope, {
        page: from.page,
        chosen: from.chosen,
        count: ready?.pages.length ?? 0,
      }).flatMap((index) => (ready?.pages[index] ? [index] : [])),
    [ready],
  );

  const crop = useCallback(
    async ({ margins, white, kind, scope }: PdfCropAsked): Promise<string | null> => {
      if (!ready || !asking) return null;
      const indexes = reached(scope, asking);
      const pages = indexes.map((index) => ready.pages[index]!);
      const names = pages.map(({ name }) => name);
      const cropping = { doc: ready.binding.doc, undo: ready.undo };
      let count: number;
      if (white) {
        const bounds = await ready.engine.whiteMargins(indexes);
        count = cropPdfPages(cropping, pdfWhiteBoxes(names, bounds), 'crop', 'white');
      } else {
        const points = {
          top: margins.top * PDF_POINTS_PER_MM,
          bottom: margins.bottom * PDF_POINTS_PER_MM,
          left: margins.left * PDF_POINTS_PER_MM,
          right: margins.right * PDF_POINTS_PER_MM,
        };
        const made = pdfMarginBoxes(pages, await ready.engine.pageBoxes(indexes), points);
        if (!made.ok) {
          debugLog('[pdf] pages-refused reason=too-little');
          return PdfPageCropsCopy.tooLittle(indexes[made.at]!);
        }
        count = cropPdfPages(cropping, made.boxes, kind, 'margins');
      }
      setAsking(null);
      if (count > 0)
        setSaid(
          kind === 'crop' || white
            ? PdfPageCropsCopy.cropped(count, indexes[0]!)
            : PdfPageCropsCopy.boxSet(kind, count, indexes[0]!),
        );
      return null;
    },
    [ready, asking, reached],
  );

  const reset = useCallback(
    (scope: PdfCropScope) => {
      if (!ready || !asking) return;
      const indexes = reached(scope, asking);
      const count = resetPdfPageBoxes(
        { doc: ready.binding.doc, undo: ready.undo },
        indexes.map((index) => ready.pages[index]!.name),
      );
      setAsking(null);
      if (count > 0) setSaid(PdfPageCropsCopy.resetDone(count, indexes[0]!));
    },
    [ready, asking, reached],
  );

  const actions: OfficeActions = useMemo(
    () => (editing && ready?.pages[page] ? { [PAGES_CROP]: { run: () => ask() } } : {}),
    [editing, ready, page, ask],
  );

  const editAnyway = useCallback(() => {
    if (!held || !ready) return;
    PdfEditAnyway.keep(ready.storedFile);
    setHeld(null);
    void open(held.index, held.drawn);
  }, [held, ready, open]);

  const cancel = useCallback(() => {
    asked.current += 1;
    setHeld(null);
    setAsking(null);
  }, []);

  return {
    actions,
    cropping,
    toolSaid: inHand && editing ? PdfPageCropsCopy.toolInHand : '',
    onKey,
    asking: editing ? asking : null,
    invalidating: held?.sentence ?? null,
    said,
    ask,
    crop,
    reset,
    editAnyway,
    cancel,
  };
}
