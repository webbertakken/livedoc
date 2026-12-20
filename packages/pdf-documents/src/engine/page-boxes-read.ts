// A page's boxes in the reader (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing"):
// its sheet, the crop box it is shown within, the file's own trim, bleed and art boxes; setting the crop box it is
// shown within; and the bounds of what is drawn on its sheet, for Remove white margins.
import type { PageBoxesRead, PageMatrix } from '../engine-contract';
import { PDF_WHITE_LEVEL, PDF_WHITE_MARGIN_MAX_PIXELS } from '../limits';
import type { Box } from '../mark';
import { drawPage } from './draw-page';
import type { ReaderFile } from './reader-file';

// A crop box wider than any sheet: the reader cuts a crop box to the sheet, so the box it then shows is the sheet,
// inherited or not.
const PROBE = 1e7;
const PROBE_BOX: Box = [-PROBE, -PROBE, PROBE, PROBE];

/** The box the page is shown within now: its crop box cut to its sheet. */
export function shownBox(file: ReaderFile, page: number): Box | null {
  const rect = file.alloc(16);
  try {
    // FS_RECTF: left, top, right, bottom.
    if (!file.p.FPDF_GetPageBoundingBox(page, rect)) return null;
    const at = (n: number) => file.held(file.runtime.getValue(rect + n * 4, 'float'));
    return [at(0), at(3), at(2), at(1)];
  } finally {
    file.free(rect);
  }
}

type BoxGetter = (page: number, l: number, b: number, r: number, t: number) => boolean;

/** A box the page's own dictionary names; null where it names none. */
function ownBox(file: ReaderFile, page: number, get: BoxGetter): Box | null {
  const sides = file.alloc(16);
  try {
    if (!get(page, sides, sides + 4, sides + 8, sides + 12)) return null;
    const at = (n: number) => file.held(file.runtime.getValue(sides + n * 4, 'float'));
    return [at(0), at(1), at(2), at(3)];
  } finally {
    file.free(sides);
  }
}

/** Sets the crop box the page is shown within; the reader reckons the page's size from it at once. */
export function setCropBox(file: ReaderFile, page: number, [l, b, r, t]: Box): void {
  file.p.FPDFPage_SetCropBox(page, l, b, r, t);
}

/** Sets the page's sheet: its media box. */
export function setMediaBox(file: ReaderFile, page: number, [l, b, r, t]: Box): void {
  file.p.FPDFPage_SetMediaBox(page, l, b, r, t);
}

/** The page's sheet and the box it is shown within now, which it is shown within again after. */
export function sheetOf(file: ReaderFile, page: number): { sheet: Box; shown: Box } | null {
  const shown = shownBox(file, page);
  if (!shown) return null;
  setCropBox(file, page, PROBE_BOX);
  const sheet = shownBox(file, page);
  setCropBox(file, page, shown);
  return sheet ? { sheet, shown } : null;
}

/** A page's boxes as shown; null where the reader reads no box of it. */
export function readPageBoxes(file: ReaderFile, page: number): PageBoxesRead | null {
  const { p } = file;
  const boxes = sheetOf(file, page);
  if (!boxes) return null;
  return {
    media: boxes.sheet,
    crop: boxes.shown,
    trim: ownBox(file, page, p.FPDFPage_GetTrimBox),
    bleed: ownBox(file, page, p.FPDFPage_GetBleedBox),
    art: ownBox(file, page, p.FPDFPage_GetArtBox),
  };
}

/** The box in page space a run of pixels covers, a picture drawn with `toView` at `fit` pixels a point. */
function pageBoxOf(
  [a, b, c, d, e, f]: PageMatrix,
  fit: number,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
): Box {
  const det = a * d - b * c;
  const corners = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ].map(([px, py]) => {
    const vx = px! / fit - e;
    const vy = py! / fit - f;
    return [(d * vx - c * vy) / det, (-b * vx + a * vy) / det] as const;
  });
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Where any pixel is not white, as `[left, top, right, bottom]` in pixels, the right and bottom past it; null if none. */
function inkedBounds(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): [number, number, number, number] | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    const row = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const at = row + x * 4;
      if (
        rgba[at]! >= PDF_WHITE_LEVEL &&
        rgba[at + 1]! >= PDF_WHITE_LEVEL &&
        rgba[at + 2]! >= PDF_WHITE_LEVEL
      )
        continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  return right < 0 ? null : [left, top, right + 1, bottom + 1];
}

/**
 * The bounds of what is drawn on the sheet of the page at `index`, the file's own marks included, in its own points:
 * the page drawn whole on its sheet at a pixel a point, or fewer where the sheet is large, every pixel not white
 * counted. Null where nothing is drawn, or there is no such page. The page is shown within its crop box again after.
 */
export function whiteMarginsOf(file: ReaderFile, index: number): Box | null | undefined {
  const boxes = file.withPage(index, (page) => {
    const read = sheetOf(file, page);
    if (read) setCropBox(file, page, read.sheet);
    return read;
  });
  if (!boxes) return undefined;
  try {
    const [l, b, r, t] = boxes.sheet;
    const scale = Math.min(1, Math.sqrt(PDF_WHITE_MARGIN_MAX_PIXELS / ((r - l) * (t - b))));
    const drawn = drawPage(file, index, scale, PDF_WHITE_MARGIN_MAX_PIXELS);
    if (!drawn) return undefined;
    const inked = inkedBounds(drawn.rgba, drawn.width, drawn.height);
    if (!inked) return null;
    // The picture's pixels a point: its width over the page's as shown.
    const shownWidth = Math.abs(drawn.toView[0]) * (r - l) + Math.abs(drawn.toView[2]) * (t - b);
    const fit = drawn.width / shownWidth;
    const box = pageBoxOf(drawn.toView, fit, inked);
    // Within the sheet: a pixel's edge may reach a hair past it.
    return [Math.max(box[0], l), Math.max(box[1], b), Math.min(box[2], r), Math.min(box[3], t)];
  } finally {
    file.withPage(index, (page) => setCropBox(file, page, boxes.shown));
  }
}
