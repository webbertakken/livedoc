'use client';

// A thumbnail's picture (docs/specs/035-pdf-documents/reading-surface.md "Thumbnails"; organising-pages.md "The
// organise view"): drawn near its list's view on the engine's one line, behind every page and tile, upright at the
// screen's pixel ratio; let go far from view; drawn again for a page's text edits or a new drawer. The left panel and
// the organise view each draw on their own place in the line.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PageInfo, PageMatrix } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { PdfPageDrawer, PdfThumbnailLine } from './pdf-page-drawer';
import { paintPicture } from './pdf-paint';

// `by`: the drawer that drew it; a replaced stored file comes with another, and the thumbnail is drawn again. As it
// is for `drawing`, the page's count of draws for its text edits.
type Drawn = { toView: PageMatrix; by: PdfPageDrawer; drawing: number; width: number };

export type PdfThumbnailPicture = {
  /** Hands the hook the canvas the picture is painted on. */
  readonly attach: (canvas: HTMLCanvasElement | null) => void;
  /** How the picture shown maps the page to it; null while none is. */
  readonly toView: PageMatrix | null;
};

export function usePdfThumbnailPicture({
  index,
  page,
  width,
  line,
  wanted,
  held,
  drawer,
  drawing,
}: {
  index: number;
  page: Pick<PageInfo, 'width'>;
  /** The thumbnail's width in CSS pixels. */
  width: number;
  line: PdfThumbnailLine;
  // Near its list's view: drawn. Held: its picture is kept though it left view.
  wanted: boolean;
  held: boolean;
  drawer: PdfPageDrawer;
  drawing: number;
}): PdfThumbnailPicture {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  // Its picture was let go far from view: the one drawn is gone from the canvas until it is drawn again.
  const letGo = useRef(false);

  useEffect(() => {
    if (!held) {
      drawer.forgetThumbnail(index, line);
      if (canvas.current) canvas.current.width = canvas.current.height = 0;
      letGo.current = true;
      return;
    }
    const current =
      drawn?.by === drawer && drawn.drawing === drawing && drawn.width === width && !letGo.current;
    if (!wanted || current) return;
    let settled = false;
    // Upright, at the screen's pixel ratio: CSS pixels a point times device pixels a CSS pixel.
    const scale = (width / page.width) * (window.devicePixelRatio || 1);
    void drawer.drawThumbnail(index, scale, line).then((bitmap) => {
      settled = true;
      if (!bitmap) {
        debugLog(`[pdf] thumbnail-failed page=${index + 1}`);
        return;
      }
      if (!canvas.current) return drawer.givePixels(bitmap);
      paintPicture(canvas.current, bitmap);
      drawer.givePixels(bitmap);
      letGo.current = false;
      setDrawn({ toView: bitmap.toView, by: drawer, drawing, width });
    });
    // A thumbnail that leaves view before its turn is never drawn.
    return () => {
      if (!settled) drawer.forgetThumbnail(index, line);
    };
  }, [held, wanted, drawn, drawer, drawing, index, line, page.width, width]);

  const attach = useCallback((element: HTMLCanvasElement | null) => {
    canvas.current = element;
  }, []);

  return { attach, toView: held && drawn ? drawn.toView : null };
}
