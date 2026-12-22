'use client';

// A page's picture (docs/specs/035-pdf-documents/reading-surface.md "The pages"): drawn while the page is near view,
// again once its size has settled on another scale, at once for another turn or for its text typed in
// (editing-text.md "Typing": the page under the caret is drawn again at once); let go once it is far from view. The
// picture there stays until the new one is painted over it. A page that cannot be drawn is refused alone, in its own
// frame (opening.md "Refusals"), and drawn once more on Try again. A picture softer than the screen, which the tiles
// sharpen, is compared with the one before it, so a change draws again only the tiles it touched (pdf-picture-changes).
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Mark,
  PageInfo,
  PageMatrix,
  PageName,
  PageTurns,
  PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { paintPicture, REDRAW_SETTLE_MS } from './pdf-paint';
import { pictureScale, type PdfPageDrawer } from './pdf-page-drawer';
import { PdfPictureChanges, type PdfPicturePrint } from './pdf-picture-changes';
import { useCanvasRelease } from './useCanvasRelease';

export type DrawnPicture = {
  toView: PageMatrix;
  scale: number;
  turns: PageTurns;
  fileMarks: readonly string[];
  by: PdfPageDrawer;
  // How many times the page had been drawn again for its text typed in.
  drawing: number;
  // How many times Try again had been pressed.
  tries: number;
  // Where the picture changed since it was first drawn, for the tiles over it.
  changes: PdfPictureChanges;
};

export function usePdfPagePicture({
  index,
  page,
  cssPerPoint,
  turns,
  wanted,
  held,
  drawer,
  engine,
  onFileMarks,
  drawing,
}: {
  index: number;
  page: PageInfo;
  cssPerPoint: number;
  turns: PageTurns;
  wanted: boolean;
  held: boolean;
  drawer: PdfPageDrawer;
  engine: Pick<PdfEngine, 'fileMarks'>;
  onFileMarks: (page: PageName, marks: readonly Mark[]) => void;
  drawing: number;
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [drawn, setDrawn] = useState<DrawnPicture | null>(null);
  const [failed, setFailed] = useState(false);
  // Try again's presses: each one draws the page once more, whatever is shown there.
  const [tries, setTries] = useState(0);
  // The last picture painted that the tiles sharpen, as compared.
  const printed = useRef<PdfPicturePrint | null>(null);
  const tryAgain = useCallback(() => {
    debugLog(`[pdf] page-try-again page=${index + 1}`);
    setFailed(false);
    setTries((was) => was + 1);
  }, [index]);
  useEffect(() => {
    if (!held) {
      if (drawn) debugLog(`[pdf] page-let-go page=${index + 1}`);
      drawer.forget(index);
      if (canvas.current) canvas.current.width = canvas.current.height = 0;
      return;
    }
    if (!wanted) return;
    const pixelRatio = window.devicePixelRatio || 1;
    const scale = pictureScale(page, cssPerPoint, pixelRatio);
    // Softer than the screen: the tiles sharpen it (reading-surface.md "The pages").
    const tiled = scale < cssPerPoint * pixelRatio;
    // A picture let go leaves its canvas empty: drawn again once the page is held again.
    if (
      drawn &&
      canvas.current?.width &&
      drawn.by === drawer &&
      drawn.turns === turns &&
      drawn.drawing === drawing &&
      drawn.tries === tries &&
      Math.abs(drawn.scale - scale) < 0.01
    )
      return;
    let cancelled = false;
    const timer = setTimeout(
      () => {
        void drawer.draw(index, scale, turns).then(async (bitmap) => {
          if (cancelled) return bitmap && drawer.givePixels(bitmap);
          if (!bitmap) {
            debugLog(`[pdf] page-refused page=${index + 1} reason=draw_failed`);
            return setFailed(true);
          }
          const fileMarks = await engine.fileMarks(index);
          if (cancelled || !canvas.current) return drawer.givePixels(bitmap);
          paintPicture(canvas.current, bitmap);
          const print = tiled ? PdfPictureChanges.print(bitmap, turns) : null;
          const differ = print ? PdfPictureChanges.differing(printed.current, print) : null;
          printed.current = print;
          const before = drawn?.changes ?? PdfPictureChanges.none;
          const changes = differ ? PdfPictureChanges.counted(before, differ) : before;
          if (differ?.length)
            debugLog(`[pdf] picture-changed page=${index + 1} cells=${differ.length}`);
          // On its canvas: the pixels go back for the next page to be drawn into (reading-surface.md "The pages").
          drawer.givePixels(bitmap);
          debugLog(`[pdf] page-painted page=${index + 1} drawing=${drawing}`);
          setFailed(false);
          const marks = fileMarks.map((mark) => mark.id);
          onFileMarks(
            page.name,
            fileMarks.flatMap((mark) => (mark.mark ? [mark.mark] : [])),
          );
          setDrawn({
            toView: bitmap.toView,
            scale,
            turns,
            fileMarks: marks,
            by: drawer,
            drawing,
            tries,
            changes,
          });
        });
      },
      // A turn is drawn at once: the picture there is the page on its other side. Typed text is drawn at once.
      drawn && drawn.turns === turns && drawn.drawing === drawing && drawn.tries === tries
        ? REDRAW_SETTLE_MS
        : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    wanted,
    held,
    cssPerPoint,
    page,
    turns,
    index,
    drawer,
    engine,
    drawn,
    onFileMarks,
    drawing,
    tries,
  ]);
  // A page unmounted, gone far from view, gives its canvas's pixels up at once rather than when it is collected.
  useCanvasRelease(canvas);
  // A page far from view shows no picture.
  return { canvas, drawn: held ? drawn : null, failed, tryAgain };
}
