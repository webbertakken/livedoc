'use client';

// The pages of a PDF before its workspace is there (docs/specs/035-pdf-documents/performance.md "The first pages";
// reading-surface.md "The pages"): laid out and scrolled by the view every PDF has (usePdfView.ts), the pages in view
// drawn by the engine in the person's look, and nothing over them: no text to select, no link, no mark. For
// assistive technology the PDF is still opening.
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { PageInfo, PageTurns, PdfEngine } from '@livedoc/pdf-documents';
import { pdfPageDrawer, type PdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import { CSS_PER_POINT, type PdfPageBox } from '@/lib/pdf-document/pdf-page-layout';
import { usePdfPagePicture } from '@/lib/pdf-document/usePdfPagePicture';
import { usePdfPagesLook } from '@/lib/pdf-document/usePdfPagesLook';
import { usePdfView } from '@/lib/pdf-document/usePdfView';
import { PDF_OPENING_COPY } from './PdfOpeningPage';

// A page's picture is asked with the file's own marks, which the workspace reads: here there is nothing to do with them.
const NO_FILE_MARKS = { fileMarks: () => Promise.resolve([]) };
const noMarksHeard = () => {};

export function PdfFirstPagesView({
  tabId,
  pages,
  engine,
  onDrawn,
  onPlace,
}: {
  tabId: string;
  pages: readonly PageInfo[];
  engine: Pick<PdfEngine, 'drawPage' | 'drawTile' | 'givePixels'>;
  // The first page to be drawn is on its canvas, or cannot be drawn; its number. Told once.
  onDrawn: (page: number) => void;
  // Hands over what keeps the place in view for the tab's next surface; it answers whether there was one to keep.
  onPlace: (keep: () => boolean) => void;
}) {
  const { look } = usePdfPagesLook();
  const drawer = useMemo(
    () =>
      pdfPageDrawer({
        drawPage: (index, scale, turns) => engine.drawPage(index, scale, turns, undefined, look),
        drawTile: engine.drawTile,
        givePixels: (pixels) => engine.givePixels(pixels),
      }),
    [engine, look],
  );
  const { attach, layout, scale, view, viewport, viewStore, keepView } = usePdfView(pages, tabId);
  const shown = useSyncExternalStore(viewStore.subscribe, viewStore.get, viewStore.get);

  useEffect(() => {
    onPlace(() => {
      const { left, top } = viewStore.get();
      const moved = left > 0 || top > 0;
      if (moved) keepView();
      return moved;
    });
  }, [onPlace, viewStore, keepView]);

  const told = useRef(false);
  const tellDrawn = (index: number) => {
    if (told.current) return;
    told.current = true;
    onDrawn(index + 1);
  };

  const inView = (box: PdfPageBox) =>
    box.top < shown.top + shown.height && box.top + box.height > shown.top;
  return (
    <div
      ref={attach}
      role="region"
      aria-label="Pages"
      // Scrolled by the keyboard too, from the first page shown.
      tabIndex={0}
      data-pdf-look={look}
      className="min-h-0 flex-1 touch-pan-x touch-pan-y overflow-auto bg-(--office-ground) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-inset"
    >
      <p role="status" className="sr-only">
        {PDF_OPENING_COPY}
      </p>
      <div className="relative" style={{ width: layout.width, height: layout.height }}>
        {viewport.width > 0
          ? layout.boxes
              .filter(inView)
              .map((box) => (
                <PdfFirstPage
                  key={pages[box.index]!.name}
                  box={box}
                  page={pages[box.index]!}
                  cssPerPoint={scale * CSS_PER_POINT}
                  turns={view.turns}
                  drawer={drawer}
                  onDrawn={tellDrawn}
                />
              ))
          : null}
      </div>
    </div>
  );
}

function PdfFirstPage({
  box,
  page,
  cssPerPoint,
  turns,
  drawer,
  onDrawn,
}: {
  box: PdfPageBox;
  page: PageInfo;
  cssPerPoint: number;
  turns: PageTurns;
  drawer: PdfPageDrawer;
  onDrawn: (index: number) => void;
}) {
  const { canvas, drawn, failed } = usePdfPagePicture({
    index: box.index,
    page,
    cssPerPoint,
    turns,
    wanted: true,
    held: true,
    drawer,
    engine: NO_FILE_MARKS,
    onFileMarks: noMarksHeard,
    drawing: 0,
  });
  const settled = drawn !== null || failed;
  const latest = useRef(onDrawn);
  useEffect(() => {
    latest.current = onDrawn;
  });
  useEffect(() => {
    if (settled) latest.current(box.index);
  }, [settled, box.index]);
  return (
    <div
      aria-hidden
      data-pdf-first-page={box.index + 1}
      data-pdf-first-page-drawn={drawn !== null}
      className="absolute bg-(--pdf-paper) shadow-sm outline outline-1 outline-(--office-line)"
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
    >
      <canvas ref={canvas} className="block h-full w-full" />
    </div>
  );
}
