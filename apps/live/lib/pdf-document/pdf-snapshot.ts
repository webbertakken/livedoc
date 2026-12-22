// Edit > Take a snapshot (docs/specs/035-pdf-documents/reading-surface.md "Edit"): a box dragged on the pages, cut to
// the page under its middle, and that part of the page drawn as the view shows it, turned and with the layers shown,
// on light paper with the live marks over it, at the view's scale times the screen's pixel ratio, as a PNG. The
// browser's canvas encodes it (pdf-thumbnail-canvas.ts), so that half is proven in a browser.
import {
  PDF_PICTURE_MAX_PIXELS,
  type Mark,
  type PageInfo,
  type PageTurns,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import type { PictureCrop } from './pdf-thumbnail-canvas';
import type { PdfThumbnailPicture } from './pdf-thumbnail';
import type { PdfWindowBox } from './usePdfAreaDrag';
import { PdfView } from './pdf-view';

/** A page as the window shows it: its place in the order and its box. */
export type SnapshotPage = { readonly index: number; readonly box: PdfWindowBox };

/** A snapshot's box cut to its page: the page, the cut box in the window, and the page's own box. */
export type SnapshotCut = {
  readonly index: number;
  readonly cut: PdfWindowBox;
  readonly page: PdfWindowBox;
};

/** A snapshot as drawn: the PNG and its size in pixels. */
export type SnapshotDrawn = { readonly png: Blob; readonly width: number; readonly height: number };

const contains = (box: PdfWindowBox, x: number, y: number): boolean =>
  x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;

/** A box dragged cut to the page under its middle; null where its middle is on no page. */
export function snapshotCut(
  dragged: PdfWindowBox,
  pages: readonly SnapshotPage[],
): SnapshotCut | null {
  const x = dragged.left + dragged.width / 2;
  const y = dragged.top + dragged.height / 2;
  const under = pages.find((page) => contains(page.box, x, y));
  if (!under) return null;
  const { box: page } = under;
  const left = Math.max(dragged.left, page.left);
  const top = Math.max(dragged.top, page.top);
  const right = Math.min(dragged.left + dragged.width, page.left + page.width);
  const bottom = Math.min(dragged.top + dragged.height, page.top + page.height);
  return {
    index: under.index,
    cut: { left, top, width: right - left, height: bottom - top },
    page,
  };
}

/**
 * The scale a page is drawn at for a snapshot (1 is 72 dpi): as the view shows it, times the screen's pixel ratio,
 * lowered to keep the whole page within PDF_PICTURE_MAX_PIXELS.
 */
export function snapshotScale(
  page: Pick<PageInfo, 'width' | 'height'>,
  turns: PageTurns,
  shownWidth: number,
  pixelRatio: number,
): number {
  const shown = PdfView.sizeTurned(page, turns);
  return Math.min(
    (shownWidth / shown.width) * pixelRatio,
    Math.sqrt(PDF_PICTURE_MAX_PIXELS / (page.width * page.height)),
  );
}

/** The cut box in the pixels of the page drawn: whole pixels, at least one each way, within the picture. */
export function snapshotCrop(
  { cut, page }: Pick<SnapshotCut, 'cut' | 'page'>,
  drawn: { readonly width: number; readonly height: number },
): PictureCrop {
  const across = drawn.width / page.width;
  const down = drawn.height / page.height;
  const x = Math.min(drawn.width - 1, Math.max(0, Math.floor((cut.left - page.left) * across)));
  const y = Math.min(drawn.height - 1, Math.max(0, Math.floor((cut.top - page.top) * down)));
  const right = Math.min(drawn.width, Math.ceil((cut.left + cut.width - page.left) * across));
  const bottom = Math.min(drawn.height, Math.ceil((cut.top + cut.height - page.top) * down));
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

export type SnapshotDeps = {
  readonly engine: Pick<PdfEngine, 'drawPage'>;
  readonly page: PageInfo;
  readonly turns: PageTurns;
  /** The layers this person hides, by id; null while they are as the file sets them. */
  readonly hidden: readonly string[] | null;
  /** The live marks on the page, none while View > Marks hides them. */
  readonly marks: readonly Mark[];
  readonly pixelRatio: number;
  /** A page and its marks encoded as a PNG, cut to the crop (pdf-thumbnail-canvas.ts). */
  readonly encode: (
    picture: PdfThumbnailPicture,
    quality: number,
    type: 'image/png',
    crop: PictureCrop,
  ) => Promise<Uint8Array<ArrayBuffer> | null>;
};

/** The cut part of its page drawn as a PNG; rejects where the page or the picture cannot be made. */
export async function drawSnapshot(cut: SnapshotCut, deps: SnapshotDeps): Promise<SnapshotDrawn> {
  const { engine, page, turns, hidden } = deps;
  const scale = snapshotScale(page, turns, cut.page.width, deps.pixelRatio);
  const bitmap = await engine.drawPage(cut.index, scale, turns, hidden ?? undefined, 'paper');
  if (!bitmap) throw new Error(`page ${cut.index + 1} not drawn`);
  const crop = snapshotCrop(cut, bitmap);
  const shown = PdfView.sizeTurned(page, turns);
  const bytes = await deps.encode({ bitmap, marks: deps.marks, page: shown }, 1, 'image/png', crop);
  if (!bytes) throw new Error('picture not encoded');
  return { png: new Blob([bytes], { type: 'image/png' }), width: crop.width, height: crop.height };
}
