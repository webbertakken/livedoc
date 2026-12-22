'use client';

// Edit > Take a snapshot (docs/specs/035-pdf-documents/reading-surface.md "Edit"): the snapshot tool, taken as the Hand
// is; its drag (usePdfAreaDrag.ts) cut to a page and that part put on the clipboard as a PNG, the write begun in the
// release so the browser still counts it as the person's. The copied box stays on the pages a moment, said politely.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PDF_SNAPSHOT_SHOWN_MS,
  type Mark,
  type PageInfo,
  type PageTurns,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { TAKE_A_SNAPSHOT } from './pdf-menus';
import { drawSnapshot, snapshotCut, type SnapshotDeps, type SnapshotPage } from './pdf-snapshot';
import { encodePdfThumbnail } from './pdf-thumbnail-canvas';
import { usePdfAreaDrag, type PdfWindowBox } from './usePdfAreaDrag';

export const SNAPSHOT_NOT_ALLOWED_LABEL = 'Take a snapshot (this PDF asks not to be copied)';
export const SNAPSHOT_NO_PAGE_COPY = 'Drag over a page to take a snapshot.';
export const SNAPSHOT_FAILED_COPY = "The snapshot couldn't be copied.";
export const SNAPSHOT_COPIED_SAID = 'Snapshot copied';

/** Puts a PNG to come on the system clipboard; the call is made in the gesture, the picture follows. */
export type PictureClipboard = (png: Promise<Blob>) => Promise<void>;

export const browserPictureClipboard: PictureClipboard = async (png) => {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write)
    throw new Error('no picture clipboard');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
};

/** Every page the pages' element shows, by its place in the order and its box in the window. */
const pagesShown = (element: HTMLElement): SnapshotPage[] =>
  [...element.querySelectorAll<HTMLElement>('[data-pdf-page]')].map((page) => ({
    index: Number(page.dataset.pdfPage) - 1,
    box: page.getBoundingClientRect(),
  }));

export type PdfSnapshot = {
  /** The box being dragged, null between drags. */
  dragging: PdfWindowBox | null;
  /** The box last copied, while it stays on the pages; null otherwise. */
  copied: PdfWindowBox | null;
  actions: OfficeActions;
};

export function usePdfSnapshot({
  element,
  taken,
  take,
  mayCopy,
  engine,
  pages,
  turns,
  hidden,
  marksOn,
  onProblem,
  clipboard = browserPictureClipboard,
  encode = encodePdfThumbnail,
}: {
  // The pages' scrolling element.
  element: HTMLElement | null;
  // Whether the snapshot tool is in hand.
  taken: boolean;
  // Takes the snapshot tool in hand (usePdfMarkTools.ts).
  take: () => void;
  // Whether the file lets its contents be copied.
  mayCopy: boolean;
  engine: Pick<PdfEngine, 'drawPage'> | null;
  pages: readonly PageInfo[] | null;
  turns: PageTurns;
  // The layers this person hides, by id; null while they are as the file sets them.
  hidden: readonly string[] | null;
  // The live marks drawn on a page: none while View > Marks hides them.
  marksOn: (page: PageInfo) => readonly Mark[];
  onProblem: (problem: string | null) => void;
  clipboard?: PictureClipboard;
  encode?: SnapshotDeps['encode'];
}): PdfSnapshot {
  const [copied, setCopied] = useState<PdfWindowBox | null>(null);
  const latest = useRef({ engine, pages, turns, hidden, marksOn, onProblem, clipboard, encode });
  useEffect(() => {
    latest.current = { engine, pages, turns, hidden, marksOn, onProblem, clipboard, encode };
  });

  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(null), PDF_SNAPSHOT_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = useCallback(
    (dragged: PdfWindowBox) => {
      const deps = latest.current;
      if (!element || !deps.engine || !deps.pages) return;
      const cut = snapshotCut(dragged, pagesShown(element));
      const page = cut ? deps.pages[cut.index] : undefined;
      if (!cut || !page) {
        debugLog('[pdf] snapshot-refused reason=no-page');
        return deps.onProblem(SNAPSHOT_NO_PAGE_COPY);
      }
      deps.onProblem(null);
      setCopied(null);
      const drawn = drawSnapshot(cut, {
        engine: deps.engine,
        page,
        turns: deps.turns,
        hidden: deps.hidden,
        marks: deps.marksOn(page),
        pixelRatio: window.devicePixelRatio || 1,
        encode: deps.encode,
      });
      deps.clipboard(drawn.then(({ png }) => png)).then(
        async () => {
          const { width, height } = await drawn;
          debugLog(`[pdf] snapshot-copied page=${cut.index + 1} width=${width} height=${height}`);
          track('Pdf', 'Copied', 'Snapshot');
          setCopied(cut.cut);
        },
        (error: unknown) => {
          debugLog('[pdf] snapshot-failed', String(error));
          latest.current.onProblem(SNAPSHOT_FAILED_COPY);
        },
      );
    },
    [element],
  );

  const dragging = usePdfAreaDrag(element, taken && mayCopy, {
    onBox: copy,
    // A press without a drag copies nothing.
    onPress: () => undefined,
  });

  const actions = useMemo(
    (): OfficeActions => ({
      [TAKE_A_SNAPSHOT]: {
        run: take,
        checked: taken,
        disabled: !mayCopy || !engine,
        ...(mayCopy ? {} : { label: SNAPSHOT_NOT_ALLOWED_LABEL }),
      },
    }),
    [take, taken, mayCopy, engine],
  );

  return { dragging, copied, actions };
}
