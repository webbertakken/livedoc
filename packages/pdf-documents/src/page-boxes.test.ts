// live-editing-and-storage.md "A page's own changes": a page's boxes; organising-pages.md "Rotating, cropping and
// resizing": margins from the sheet as shown, and margins that leave too little.
import { describe, expect, it } from 'vitest';
import { PDF_MAX_COORDINATE, PDF_MAX_PAGE_POINTS, PDF_MIN_PAGE_POINTS } from './limits';
import { PageBoxes } from './page-boxes';

const SHEET = [0, 0, 600, 800] as const;

describe('PageBoxes.parse', () => {
  it('reads a box of four numbers', () => {
    expect(PageBoxes.parse([10, 20, 300, 400])).toEqual([10, 20, 300, 400]);
    expect(PageBoxes.parse([-50, -50, 50, 50])).toEqual([-50, -50, 50, 50]);
  });

  it('reads a box that is none as none', () => {
    for (const value of [
      null,
      'crop',
      [10, 20, 300],
      [10, 20, 300, 400, 1],
      [300, 20, 10, 400],
      [0, 0, PDF_MIN_PAGE_POINTS - 1, 400],
      [0, 0, PDF_MAX_PAGE_POINTS + 1, 400],
      [0, 0, 400, Number.NaN],
      [PDF_MAX_COORDINATE + 1, 0, PDF_MAX_COORDINATE + 100, 100],
      ['0', 0, 100, 100],
    ])
      expect(PageBoxes.parse(value)).toBeNull();
  });

  it('reads each box of an entry, leaving out those that are none', () => {
    expect(
      PageBoxes.parseSet({
        crop: [10, 10, 300, 400],
        trim: 'no',
        art: [0, 0, 100, 100],
        rank: 'x',
      }),
    ).toEqual({ crop: [10, 10, 300, 400], art: [0, 0, 100, 100] });
    expect(PageBoxes.parseSet({ rank: 'x' })).toEqual({});
    expect(PageBoxes.parseSet({ media: [0, 0, 595, 842] })).toEqual({ media: [0, 0, 595, 842] });
  });
});

describe('PageBoxes margins', () => {
  it('reads an upright page’s margins from its sheet’s edges', () => {
    expect(PageBoxes.marginsOf(SHEET, [10, 20, 570, 760], 0)).toEqual({
      left: 10,
      bottom: 20,
      right: 30,
      top: 40,
    });
  });

  it('reads a turned page’s margins as shown', () => {
    const box = [10, 20, 570, 760] as const;
    // Turned clockwise: the sheet's left edge is shown at the top.
    expect(PageBoxes.marginsOf(SHEET, box, 90)).toEqual({
      top: 10,
      right: 40,
      bottom: 30,
      left: 20,
    });
    expect(PageBoxes.marginsOf(SHEET, box, 180)).toEqual({
      top: 20,
      right: 10,
      bottom: 40,
      left: 30,
    });
    expect(PageBoxes.marginsOf(SHEET, box, 270)).toEqual({
      top: 30,
      right: 20,
      bottom: 10,
      left: 40,
    });
  });

  it('makes the box the margins leave, the inverse of reading them, at every turn', () => {
    const box = [10, 20, 570, 760] as const;
    for (const turn of [0, 90, 180, 270] as const)
      expect(PageBoxes.boxOf(SHEET, PageBoxes.marginsOf(SHEET, box, turn), turn)).toEqual(box);
  });

  it('makes no box where the margins leave too little across or down', () => {
    const margins = { top: 0, bottom: 0, left: 300, right: 300 - PDF_MIN_PAGE_POINTS + 0.5 };
    expect(PageBoxes.boxOf(SHEET, margins, 0)).toBeNull();
    expect(PageBoxes.boxOf(SHEET, { ...margins, right: 300 - PDF_MIN_PAGE_POINTS }, 0)).toEqual([
      300,
      0,
      300 + PDF_MIN_PAGE_POINTS,
      800,
    ]);
    expect(PageBoxes.boxOf(SHEET, { top: 500, bottom: 500, left: 0, right: 0 }, 0)).toBeNull();
  });

  it('tells two boxes alike', () => {
    expect(PageBoxes.same([0, 0, 1, 2], [0, 0, 1, 2])).toBe(true);
    expect(PageBoxes.same([0, 0, 1, 2], [0, 0, 1, 3])).toBe(false);
    expect(PageBoxes.same(undefined, [0, 0, 1, 2])).toBe(false);
    expect(PageBoxes.same(undefined, undefined)).toBe(true);
  });
});

// organising-pages.md "Rotating, cropping and resizing": Resize keeps the content at its size, centred.
describe('PageBoxes.resized', () => {
  it('centres a box of the size as shown on the box the page was shown within', () => {
    expect(PageBoxes.resized([0, 0, 600, 800], [400, 500], 0)).toEqual([100, 150, 500, 650]);
    // Turned a quarter: the size shown is across the sheet's height.
    expect(PageBoxes.resized([0, 0, 600, 800], [400, 500], 90)).toEqual([50, 200, 550, 600]);
    expect(PageBoxes.resized([0, 0, 600, 800], [800, 1000], 270)).toEqual([-200, 0, 800, 800]);
  });

  it('makes no box of a side out of bounds, or out of reach', () => {
    expect(PageBoxes.resized([0, 0, 600, 800], [PDF_MIN_PAGE_POINTS - 1, 500], 0)).toBeNull();
    expect(PageBoxes.resized([0, 0, 600, 800], [500, PDF_MAX_PAGE_POINTS + 1], 0)).toBeNull();
    const far = PDF_MAX_COORDINATE - 100;
    expect(PageBoxes.resized([far, 0, far + 10, 10], [1000, 1000], 0)).toBeNull();
  });
});
