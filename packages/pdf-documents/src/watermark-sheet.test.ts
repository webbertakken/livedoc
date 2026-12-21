// docs/specs/035-pdf-documents/document-tools.md "A watermark": a picture's or a page's scale, a share of the page as
// shown or of its own size, its place and its turn; "A watermark in the file": one form a sheet, shared.
import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { Watermark } from './watermark';
import { WatermarkSheet, type SheetWatermark } from './watermark-sheet';

const KEY = 'b'.repeat(64) as BlobKey;

const picture = (over: Partial<SheetWatermark> = {}): SheetWatermark => ({
  turn: 0,
  opacity: 50,
  offset: [0, 0],
  pages: {},
  added: 1,
  picture: { key: KEY, type: 'png', width: 400, height: 200 },
  name: 'logo.png',
  scale: { percent: 100 },
  ...over,
});

const frame = { box: [0, 0, 600, 800] as const, turn: 0 as const };
const apply = ([a, b, c, d, e, f]: readonly number[], x: number, y: number) => ({
  x: (a ?? 0) * x + (c ?? 0) * y + (e ?? 0),
  y: (b ?? 0) * x + (d ?? 0) * y + (f ?? 0),
});

describe('WatermarkSheet.placed', () => {
  it('draws a picture at its own size, its middle at the page’s', () => {
    const size = WatermarkSheet.pictureSize({ width: 400, height: 200 });
    expect(size).toEqual({ width: 300, height: 150 });
    const matrix = WatermarkSheet.placed(picture(), frame, size);
    expect(matrix.slice(0, 4)).toEqual([1, 0, -0, 1]);
    expect(apply(matrix, 150, 75)).toEqual({ x: 300, y: 400 });
  });

  it('fits a share of the page as shown, its proportions kept, relative to the page', () => {
    const size = { width: 300, height: 150 };
    const matrix = WatermarkSheet.placed(
      picture({ scale: { percent: 50, relative: true } }),
      frame,
      size,
    );
    // Half the page's 600 wide: a scale of 1, the height well within half of 800.
    expect(matrix[0]).toBeCloseTo(1);
    const tall = WatermarkSheet.placed(picture({ scale: { percent: 50, relative: true } }), frame, {
      width: 100,
      height: 800,
    });
    expect(tall[3]).toBeCloseTo(0.5);
  });

  it('moves by its offset and turns about its middle, upright on a turned page', () => {
    const size = { width: 300, height: 150 };
    const moved = WatermarkSheet.placed(picture({ offset: [10, -20], turn: 90 }), frame, size);
    expect(apply(moved, 150, 75).x).toBeCloseTo(310);
    expect(apply(moved, 150, 75).y).toBeCloseTo(380);
    expect(moved[0]).toBeCloseTo(0);
    expect(moved[1]).toBeCloseTo(1);
    const turned = WatermarkSheet.placed(picture(), { box: [0, 0, 600, 800], turn: 90 }, size);
    expect(apply(turned, 150, 75).x).toBeCloseTo(300);
    expect(apply(turned, 150, 75).y).toBeCloseTo(400);
    expect(turned[1]).toBeCloseTo(1);
  });

  it('covers its corners’ bounds', () => {
    const size = { width: 300, height: 150 };
    const matrix = WatermarkSheet.placed(picture({ turn: 90 }), frame, size);
    const [l, b, r, t] = WatermarkSheet.bounds(matrix, size);
    expect([l, b, r, t].map((n) => Math.round(n))).toEqual([225, 250, 375, 550]);
  });
});

describe('WatermarkSheet.keyOf', () => {
  it('shares a sheet between watermarks of one blob, page and opacity', () => {
    expect(WatermarkSheet.keyOf(picture())).toBe(WatermarkSheet.keyOf(picture({ turn: 45 })));
    expect(WatermarkSheet.keyOf(picture())).not.toBe(
      WatermarkSheet.keyOf(picture({ opacity: 20 })),
    );
    const page = Watermark.sheetOf(
      Watermark.parse({ ...picture(), picture: undefined, file: KEY, index: 1 })!,
    )!;
    expect(WatermarkSheet.keyOf(page)).toBe(`${KEY}|1|50`);
  });
});
