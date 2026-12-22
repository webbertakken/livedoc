// docs/specs/035-pdf-documents/reading-surface.md "The pages": a tile is redrawn alone when a change touches it. A
// page's picture drawn again at the same size is compared with the one before, cell by cell of its grid.
import { describe, expect, it } from 'vitest';
import { PDF_PICTURE_CELLS, PdfPictureChanges } from './pdf-picture-changes';

/** A white picture `width` by `height` pixels, with the pixel at `x`, `y` black where given. */
function picture(width: number, height: number, dot?: { x: number; y: number }) {
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  if (dot) rgba.fill(0, (dot.y * width + dot.x) * 4, (dot.y * width + dot.x) * 4 + 3);
  return { width, height, rgba };
}

const W = 640;
const H = 960;

describe('PdfPictureChanges', () => {
  it('finds the one cell a pixel changed in', () => {
    const before = PdfPictureChanges.print(picture(W, H), 0);
    // 20 by 30 pixels a cell: the pixel at 45, 70 is in column 2, row 2.
    const after = PdfPictureChanges.print(picture(W, H, { x: 45, y: 70 }), 0);
    expect(PdfPictureChanges.differing(before, after)).toEqual([2 * PDF_PICTURE_CELLS + 2]);
    expect(PdfPictureChanges.differing(after, after)).toEqual([]);
  });

  it('compares nothing with no picture before, another size or another turn', () => {
    const now = PdfPictureChanges.print(picture(W, H), 0);
    expect(PdfPictureChanges.differing(null, now)).toBeNull();
    expect(
      PdfPictureChanges.differing(PdfPictureChanges.print(picture(W, H + 1), 0), now),
    ).toBeNull();
    expect(PdfPictureChanges.differing(PdfPictureChanges.print(picture(W, H), 1), now)).toBeNull();
  });

  it('reads pixels off a four-byte boundary', () => {
    const whole = new Uint8ClampedArray(W * H * 4 + 1).fill(255);
    const rgba = whole.subarray(1);
    const print = PdfPictureChanges.print({ width: W, height: H, rgba }, 0);
    expect(PdfPictureChanges.differing(PdfPictureChanges.print(picture(W, H), 0), print)).toEqual(
      [],
    );
  });

  it('counts each change of a cell, and sums what a share of the page touches', () => {
    const once = PdfPictureChanges.counted(PdfPictureChanges.none, [0, 1]);
    const twice = PdfPictureChanges.counted(once, [1]);
    expect(PdfPictureChanges.counted(twice, [])).toBe(twice);
    // The first two cells of the top row, and the third alone.
    expect(PdfPictureChanges.under(twice, { left: 0, top: 0, width: 2 / 32, height: 1 / 32 })).toBe(
      3,
    );
    expect(
      PdfPictureChanges.under(twice, { left: 2 / 32, top: 0, width: 1 / 32, height: 1 / 32 }),
    ).toBe(0);
    // A share that ends just inside a cell touches it.
    expect(PdfPictureChanges.under(twice, { left: 0, top: 0, width: 0.001, height: 0.001 })).toBe(
      1,
    );
    expect(PdfPictureChanges.none.counts.every((count) => count === 0)).toBe(true);
  });
});
