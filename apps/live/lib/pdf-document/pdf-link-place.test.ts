import { describe, expect, it } from 'vitest';
import { PDF_OBJECT_MIN_SIZE_PT, type PageMatrix } from '@livedoc/pdf-documents';
import { keyedBox, movedBox, pageRectOf, resizedBox, viewBoxOf } from './pdf-link-place';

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

// building-fields.md "Arranging fields": The keys.
describe('keyedBox', () => {
  const keyed = (key: string, altKey = false, resizes = true) =>
    keyedBox(BOX, { key, altKey }, 4, { shown: SHOWN, resizes });

  it('moves the box the way the arrow points on screen', () => {
    expect(keyed('ArrowRight')).toEqual({
      box: { left: 104, top: 100, right: 204, bottom: 120 },
      placed: 'moved',
    });
    expect(keyed('ArrowUp')?.box).toEqual({ left: 100, top: 96, right: 200, bottom: 116 });
  });

  it('with ⌥ takes the right side or the bottom, → and ↓ growing it', () => {
    expect(keyed('ArrowRight', true)).toEqual({
      box: { left: 100, top: 100, right: 204, bottom: 120 },
      placed: 'resized',
    });
    expect(keyed('ArrowUp', true)?.box).toEqual({ left: 100, top: 100, right: 200, bottom: 116 });
    expect(keyed('ArrowDown', true)?.box.bottom).toBe(124);
    expect(keyed('ArrowLeft', true)?.box.right).toBe(196);
  });

  it('never shrinks a side nearer its opposite than the least size', () => {
    const thin = { left: 100, top: 100, right: 100 + PDF_OBJECT_MIN_SIZE_PT, bottom: 120 };
    const sized = keyedBox(thin, { key: 'ArrowLeft', altKey: true }, 4, {
      shown: SHOWN,
      resizes: true,
    });
    expect(sized?.box.right).toBe(100 + PDF_OBJECT_MIN_SIZE_PT);
  });

  it('moves with ⌥ where resizing is not offered, and passes over a key that is no arrow', () => {
    expect(keyed('ArrowRight', true, false)?.placed).toBe('moved');
    expect(keyed('a')).toBeNull();
  });
});
