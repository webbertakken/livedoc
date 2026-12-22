// Which page the engine draws next (docs/specs/035-pdf-documents/reading-surface.md "The pages"): one draw at a time,
// the page asked for last first, so the page a person has just scrolled to never waits behind pages they passed. A
// page that left view before its turn is never drawn. Thumbnails ("Thumbnails") wait in a second line, drawn only
// while no page or tile waits; the left panel and the organise view each keep their own place in it, so neither gives
// up the other's.
import {
  PDF_PAGE_PICTURE_MAX_PIXELS,
  type PageBitmap,
  type PageInfo,
  type PageTurns,
  type PdfEngine,
  type TileRect,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

// One draw waiting its turn, by its name: a page's picture (`page:<index>`) or a tile (its own key).
type Waiting = {
  key: string;
  run: () => Promise<PageBitmap | null>;
  settle: (bitmap: PageBitmap | null) => void;
};

/** Who asks for a thumbnail: the left panel's list or the organise view's grid. */
export type PdfThumbnailLine = 'panel' | 'grid';

export type PdfPageDrawer = {
  /**
   * The page drawn at `scale` (1 is 72 dpi), turned `turns` quarters clockwise; null when it cannot be drawn or was
   * given up before its turn.
   */
  draw: (index: number, scale: number, turns?: PageTurns) => Promise<PageBitmap | null>;
  /** Gives up a page still waiting its turn. */
  forget: (index: number) => void;
  /** A tile of a page (reading-surface.md "The pages"), in the same line as the pages: the latest asked first. */
  drawTile: (
    key: string,
    index: number,
    scale: number,
    turns: PageTurns,
    rect: TileRect,
  ) => Promise<PageBitmap | null>;
  /** Gives up a tile still waiting its turn. */
  forgetTile: (key: string) => void;
  /** A page's thumbnail for `line`, upright at `scale`: drawn only while no page or tile waits, the latest asked first. */
  drawThumbnail: (
    index: number,
    scale: number,
    line: PdfThumbnailLine,
  ) => Promise<PageBitmap | null>;
  /** Gives up a thumbnail of `line` still waiting its turn. */
  forgetThumbnail: (index: number, line: PdfThumbnailLine) => void;
  /**
   * Hands a picture's pixels back to the engine once they are on a canvas, or will never be: the next picture is drawn
   * into them, and nothing of `bitmap` is read after.
   */
  givePixels: (bitmap: PageBitmap) => void;
  /** Settles once a page's picture has been drawn: what waits for the first page to show (opening.md). */
  firstDrawn: () => Promise<void>;
};

/**
 * The scale a page's whole-page picture is drawn at: what the screen asks (`cssScale` × the device's pixel ratio), cut
 * so the picture stays within PDF_PAGE_PICTURE_MAX_PIXELS.
 */
export function pictureScale(page: PageInfo, cssScale: number, pixelRatio: number): number {
  const wanted = cssScale * pixelRatio;
  const pixels = page.width * page.height * wanted * wanted;
  return pixels <= PDF_PAGE_PICTURE_MAX_PIXELS
    ? wanted
    : wanted * Math.sqrt(PDF_PAGE_PICTURE_MAX_PIXELS / pixels);
}

const PAGE_KEY = 'page:';

export function pdfPageDrawer(
  engine: Pick<PdfEngine, 'drawPage' | 'drawTile'> & Partial<Pick<PdfEngine, 'givePixels'>>,
): PdfPageDrawer {
  const waiting: Waiting[] = [];
  const thumbnails: Waiting[] = [];
  let drawing = false;
  // Set as the promise is made, before anything can be drawn.
  let pictureDrawn!: () => void;
  const firstPicture = new Promise<void>((resolve) => (pictureDrawn = resolve));

  const next = async (): Promise<void> => {
    if (drawing) return;
    const turn = waiting.pop() ?? thumbnails.pop();
    if (!turn) return;
    drawing = true;
    // A draw the engine refuses answers nothing: the line goes on, never stalled behind it.
    const bitmap = await turn.run().catch((error: unknown) => {
      debugLog(`[pdf] draw-failed key=${turn.key}`, error);
      return null;
    });
    drawing = false;
    turn.settle(bitmap);
    if (bitmap && turn.key.startsWith(PAGE_KEY)) pictureDrawn();
    void next();
  };

  const forgetIn = (line: Waiting[], key: string) => {
    for (let at = line.length - 1; at >= 0; at -= 1) {
      if (line[at]!.key !== key) continue;
      line[at]!.settle(null);
      line.splice(at, 1);
    }
  };
  const forgetTile = (key: string) => forgetIn(waiting, key);
  const askIn = (line: Waiting[], key: string, run: Waiting['run']) =>
    new Promise<PageBitmap | null>((settle) => {
      // A draw asked for again takes its earlier ask's place.
      forgetIn(line, key);
      line.push({ key, run, settle });
      void next();
    });
  const ask = (key: string, run: Waiting['run']) => askIn(waiting, key, run);
  const pageKey = (index: number) => `${PAGE_KEY}${index}`;
  const thumbnailKey = (index: number, line: PdfThumbnailLine) => `thumbnail:${line}:${index}`;

  return {
    draw: (index, scale, turns = 0) =>
      ask(pageKey(index), () => engine.drawPage(index, scale, turns)),
    forget: (index) => forgetTile(pageKey(index)),
    drawTile: (key, index, scale, turns, rect) =>
      ask(key, () => engine.drawTile(index, scale, turns, rect)),
    forgetTile,
    drawThumbnail: (index, scale, line) =>
      askIn(thumbnails, thumbnailKey(index, line), () => engine.drawPage(index, scale, 0)),
    forgetThumbnail: (index, line) => forgetIn(thumbnails, thumbnailKey(index, line)),
    givePixels: (bitmap) => void engine.givePixels?.(bitmap.rgba),
    firstDrawn: () => firstPicture,
  };
}
