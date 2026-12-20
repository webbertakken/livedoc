// Where a picture or page watermark stands on a page (docs/specs/035-pdf-documents/document-tools.md "A watermark"):
// drawn as a sheet, one form of its own the size of the picture or the page, scaled by its scale (a share of the page
// as shown, or of its own size), its middle at the page's middle moved by its offset, turned about that middle, and
// turned again to read upright as the page is shown. Pure: the engine and the bake place every sheet through here.
import { PDF_PICTURE_POINTS_PER_PIXEL } from './added-picture';
import type { PageMatrix } from './engine-contract';
import { ownPoint, turnOf, type HeaderFooterFrame } from './header-footer';
import type { WatermarkPlacing, WatermarkSheetSource } from './watermark';

/** A sheet's own size, in points. */
export type SheetSize = { readonly width: number; readonly height: number };

/** A picture or page watermark, as its sheet is placed. */
export type SheetWatermark = WatermarkSheetSource & WatermarkPlacing;

export const WatermarkSheet = {
  /**
   * The sheet a watermark is drawn from, as one text: its blob, its page, and its opacity, which the sheet holds
   * (document-tools.md "A watermark in the file"). Two watermarks that share it share one form.
   */
  keyOf: (set: SheetWatermark): string =>
    'picture' in set
      ? `${set.picture.key}|picture|${set.opacity}`
      : `${set.file}|${set.index}|${set.opacity}`,
  /** A picture's own size: its pixels at 96 to the inch (objects.md "Where it lands"). */
  pictureSize: ({ width, height }: SheetSize): SheetSize => ({
    width: width * PDF_PICTURE_POINTS_PER_PIXEL,
    height: height * PDF_PICTURE_POINTS_PER_PIXEL,
  }),
  /**
   * The matrix drawing a sheet of `size`, its lower left corner at its origin, on a page framed `frame`: scaled, its
   * middle at the frame's middle moved by the offset, and turned about it by its turn and the page's.
   */
  placed: (set: SheetWatermark, frame: HeaderFooterFrame, size: SheetSize): PageMatrix => {
    const [left, bottom, right, top] = frame.box;
    const sideways = frame.turn === 90 || frame.turn === 270;
    const width = sideways ? top - bottom : right - left;
    const height = sideways ? right - left : top - bottom;
    const share = set.scale.percent / 100;
    const scale = set.scale.relative
      ? share * Math.min(width / size.width, height / size.height)
      : share;
    const middle = ownPoint(frame, width / 2 + set.offset[0], height / 2 + set.offset[1]);
    const radians = ((set.turn + (turnOf(frame.turn) ?? 0)) * Math.PI) / 180;
    const cos = Math.cos(radians) * scale;
    const sin = Math.sin(radians) * scale;
    // The sheet's middle, turned and scaled, lands on the middle.
    const half = { x: size.width / 2, y: size.height / 2 };
    return [
      cos,
      sin,
      -sin,
      cos,
      middle.x - (cos * half.x - sin * half.y),
      middle.y - (sin * half.x + cos * half.y),
    ];
  },
  /** The bounds a sheet placed by `matrix` covers on the page: its four corners' least and most. */
  bounds: (matrix: PageMatrix, size: SheetSize): readonly [number, number, number, number] => {
    const [a, b, c, d, e, f] = matrix;
    const corners = [
      [0, 0],
      [size.width, 0],
      [0, size.height],
      [size.width, size.height],
    ].map(([x = 0, y = 0]) => ({ x: a * x + c * y + e, y: b * x + d * y + f }));
    const xs = corners.map(({ x }) => x);
    const ys = corners.map(({ y }) => y);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  },
} as const;
