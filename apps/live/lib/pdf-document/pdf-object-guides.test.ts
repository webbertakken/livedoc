import { describe, expect, it } from 'vitest';
import { PDF_PICTURE_PAGE_MARGIN_PT, type ObjectBounds } from '@livedoc/pdf-documents';
import { guidedMove } from './pdf-object-guides';

// objects.md "Arranging": Smart guides, a moved box snapped to the page's other objects, its box and its margins.

const PAGE: ObjectBounds = [0, 0, 612, 792];
const at = (bounds: ObjectBounds) => ({ bounds, place: undefined });

describe('a moved box’s smart guides', () => {
  it('snaps its middle to the page’s middle and its bottom to another object’s top', () => {
    // 100 wide from 252: its middle at 302, 4 past the page's 306; its bottom 2 above the other's top at 300.
    const moved = [at([252, 302, 352, 352])];
    const others = [at([400, 250, 450, 300])];
    const { by, guides } = guidedMove(moved, others, PAGE, 6);
    expect(by).toEqual({ x: 4, y: -2 });
    expect(guides).toEqual(
      expect.arrayContaining([
        { axis: 'x', position: 306, start: 0, end: 792 },
        { axis: 'y', position: 300, start: 256, end: 450 },
      ]),
    );
  });

  it('snaps to the page’s margins', () => {
    const moved = [at([PDF_PICTURE_PAGE_MARGIN_PT + 3, 500, 200, 550])];
    expect(guidedMove(moved, [], PAGE, 6).by).toEqual({ x: -3, y: 0 });
  });

  it('measures several moved as the box around them, and leaves a box out of reach where it is', () => {
    const moved = [at([100, 100, 150, 150]), at([200, 200, 251, 250])];
    // Their box, 100 to 251 across, 100 to 250 up: nothing within 1 point.
    expect(guidedMove(moved, [], PAGE, 1)).toEqual({ by: { x: 0, y: 0 }, guides: [] });
  });
});
