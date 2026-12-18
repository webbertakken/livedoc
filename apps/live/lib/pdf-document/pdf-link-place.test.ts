import { describe, expect, it } from 'vitest';
import { PDF_OBJECT_MIN_SIZE_PT, type PageMatrix } from '@livedoc/pdf-documents';
import { movedBox, pageRectOf, resizedBox, viewBoxOf } from './pdf-link-place';

// objects.md "Links": Moving and resizing.
const UPRIGHT: PageMatrix = [1, 0, 0, -1, 0, 792];
// A quarter turn clockwise: page space's (x, y) shows at (792 - y, x).
const TURNED: PageMatrix = [0, 1, -1, 0, 792, 0];
const SHOWN = { width: 612, height: 792 };
const BOX = { left: 100, top: 100, right: 200, bottom: 120 };

describe('a link’s box as the page shows it', () => {
  it('is its rectangle seen through the matrix, and goes back the same, upright or turned', () => {
    expect(viewBoxOf(UPRIGHT, [100, 672, 200, 692])).toEqual(BOX);
    expect(pageRectOf(UPRIGHT, BOX)).toEqual([100, 672, 200, 692]);
    const turned = viewBoxOf(TURNED, [100, 672, 200, 692]);
    expect(turned).toEqual({ left: 100, top: 100, right: 120, bottom: 200 });
    expect(pageRectOf(TURNED, turned)).toEqual([100, 672, 200, 692]);
  });
});

describe('movedBox', () => {
  it('moves the box, keeping its size', () => {
    expect(movedBox(BOX, { x: 10, y: -20 }, SHOWN)).toEqual({
      left: 110,
      top: 80,
      right: 210,
      bottom: 100,
    });
  });

  it('stops at the page’s edges', () => {
    expect(movedBox(BOX, { x: -500, y: 2000 }, SHOWN)).toEqual({
      left: 0,
      top: 772,
      right: 100,
      bottom: 792,
    });
  });
});

describe('resizedBox', () => {
  it('takes a corner to the pointer, the opposite one staying', () => {
    expect(resizedBox(BOX, 'se', { x: 300, y: 150 }, SHOWN)).toEqual({
      left: 100,
      top: 100,
      right: 300,
      bottom: 150,
    });
    expect(resizedBox(BOX, 'nw', { x: 50, y: 90 }, SHOWN)).toEqual({
      left: 50,
      top: 90,
      right: 200,
      bottom: 120,
    });
  });

  it('takes a side alone, never past the page or nearer its opposite than the narrowest side', () => {
    expect(resizedBox(BOX, 'e', { x: 900, y: 0 }, SHOWN)).toEqual({ ...BOX, right: 612 });
    expect(resizedBox(BOX, 'n', { x: 0, y: 500 }, SHOWN)).toEqual({
      ...BOX,
      top: 120 - PDF_OBJECT_MIN_SIZE_PT,
    });
    expect(resizedBox(BOX, 'w', { x: -40, y: 0 }, SHOWN)).toEqual({ ...BOX, left: 0 });
  });
});
