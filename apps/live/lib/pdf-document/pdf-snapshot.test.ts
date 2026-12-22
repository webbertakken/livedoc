// docs/specs/035-pdf-documents/reading-surface.md "Edit": a snapshot's box is cut to the page under its middle; the
// page is drawn as the view shows it, turned and with the layers shown, on light paper, at the view's scale times the
// screen's pixel ratio, the whole page within PDF_PICTURE_MAX_PIXELS, with the live marks over it, as a PNG.
import { describe, expect, it, vi } from 'vitest';
import { PDF_PICTURE_MAX_PIXELS, type PageBitmap, type PageInfo } from '@livedoc/pdf-documents';
import { drawSnapshot, snapshotCrop, snapshotCut, snapshotScale } from './pdf-snapshot';

const at = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
});

// Two pages, 612 by 792 points, shown at 1 css pixel a point, one under the other with a gap of 16.
const PAGES = [
  { index: 0, box: at(100, 0, 612, 792) },
  { index: 1, box: at(100, 808, 612, 792) },
];

const LETTER = {
  name: 'p1',
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
} as unknown as PageInfo;

describe('snapshotCut', () => {
  it('cuts a box to the page under its middle', () => {
    // From 600, 760 to 700, 860: its middle, 650, 810, is on the second page; cut there to 600, 808 to 700, 860.
    expect(snapshotCut(at(600, 760, 100, 100), PAGES)).toEqual({
      index: 1,
      cut: at(600, 808, 100, 52),
      page: PAGES[1]!.box,
    });
  });

  it('cuts off what lies beside the page', () => {
    expect(snapshotCut(at(600, 100, 200, 40), PAGES)?.cut).toEqual(at(600, 100, 112, 40));
  });

  it('keeps a box wholly on a page as it is', () => {
    expect(snapshotCut(at(200, 100, 50, 40), PAGES)?.cut).toEqual(at(200, 100, 50, 40));
  });

  it('finds no page for a box whose middle is between the pages, or beside them', () => {
    expect(snapshotCut(at(300, 780, 100, 40), PAGES)).toBeNull();
    expect(snapshotCut(at(0, 100, 80, 40), PAGES)).toBeNull();
    expect(snapshotCut(at(200, 100, 50, 40), [])).toBeNull();
  });
});

describe('snapshotScale', () => {
  it('draws the page as the view shows it, times the screen’s pixel ratio', () => {
    // Shown 918 css pixels wide: 1.5 a point; twice that on a screen of ratio 2.
    expect(snapshotScale(LETTER, 0, 918, 2)).toBe(3);
  });

  it('measures a turned page across its height', () => {
    // On its side, the page shows 792 points wide.
    expect(snapshotScale(LETTER, 1, 792, 1)).toBe(1);
    expect(snapshotScale(LETTER, 3, 1584, 1)).toBe(2);
  });

  it('keeps the whole page within PDF_PICTURE_MAX_PIXELS', () => {
    const scale = snapshotScale(LETTER, 0, 612 * 40, 2);
    expect(scale).toBeCloseTo(Math.sqrt(PDF_PICTURE_MAX_PIXELS / (612 * 792)));
    expect(612 * scale * 792 * scale).toBeLessThanOrEqual(PDF_PICTURE_MAX_PIXELS + 1);
  });
});

describe('snapshotCrop', () => {
  it('maps the cut box into the pixels of the page drawn, whole pixels outward', () => {
    // The page drawn at twice the box it shows in.
    const cut = { cut: at(150.4, 20.6, 100.2, 50), page: at(100, 0, 612, 792) };
    expect(snapshotCrop(cut, { width: 1224, height: 1584 })).toEqual({
      x: 100,
      y: 41,
      width: 202,
      height: 101,
    });
  });

  it('stays within the picture, at least a pixel each way', () => {
    const page = at(0, 0, 100, 100);
    expect(
      snapshotCrop({ cut: at(99.9, 99.9, 0.1, 0.1), page }, { width: 50, height: 50 }),
    ).toEqual({ x: 49, y: 49, width: 1, height: 1 });
    expect(snapshotCrop({ cut: at(0, 0, 100, 100), page }, { width: 50, height: 50 })).toEqual({
      x: 0,
      y: 0,
      width: 50,
      height: 50,
    });
  });
});

describe('drawSnapshot', () => {
  const bitmap = (width: number, height: number) =>
    ({
      width,
      height,
      rgba: new Uint8ClampedArray(0),
      toView: [1, 0, 0, 1, 0, 0],
    }) as unknown as PageBitmap;

  it('draws the page turned, with the layers shown, on light paper, and encodes the cut part as a PNG', async () => {
    const drawPage = vi.fn(async () => bitmap(1584, 1224));
    const encode = vi.fn(async () => new Uint8Array([1, 2, 3]));
    const marks = [{ id: 'm1' }] as never;
    // The page turned once: it shows 792 wide, at 1 a point, on a screen of ratio 2.
    const cut = { index: 0, cut: at(10, 20, 30, 40), page: at(0, 0, 792, 612) };
    const drawn = await drawSnapshot(cut, {
      engine: { drawPage },
      page: LETTER,
      turns: 1,
      hidden: ['layer-1'],
      marks,
      pixelRatio: 2,
      encode,
    });
    expect(drawPage).toHaveBeenCalledWith(0, 2, 1, ['layer-1'], 'paper');
    const crop = { x: 20, y: 40, width: 60, height: 80 };
    expect(encode).toHaveBeenCalledWith(
      {
        bitmap: expect.objectContaining({ width: 1584 }),
        marks,
        page: { ...LETTER, width: 792, height: 612 },
      },
      1,
      'image/png',
      crop,
    );
    expect(drawn.png.type).toBe('image/png');
    expect(drawn.png.size).toBe(3);
    expect(drawn).toMatchObject({ width: 60, height: 80 });
  });

  it('draws the layers as the file sets them while the person hides none', async () => {
    const drawPage = vi.fn(async () => bitmap(612, 792));
    const encode = vi.fn(async () => new Uint8Array([1]));
    const cut = { index: 0, cut: at(0, 0, 10, 10), page: at(0, 0, 612, 792) };
    const deps = {
      engine: { drawPage },
      page: LETTER,
      turns: 0 as const,
      hidden: null,
      marks: [],
      encode,
    };
    await drawSnapshot(cut, { ...deps, pixelRatio: 1 } as const);
    expect(drawPage).toHaveBeenCalledWith(0, 1, 0, undefined, 'paper');
  });

  it('rejects where the page is not drawn, or the picture not made', async () => {
    const cut = { index: 2, cut: at(0, 0, 10, 10), page: at(0, 0, 612, 792) };
    const deps = { page: LETTER, turns: 0, hidden: null, marks: [], pixelRatio: 1 } as const;
    await expect(
      drawSnapshot(cut, {
        ...deps,
        engine: { drawPage: async () => null },
        encode: async () => new Uint8Array([1]),
      }),
    ).rejects.toThrow('page 3 not drawn');
    await expect(
      drawSnapshot(cut, {
        ...deps,
        engine: { drawPage: async () => bitmap(612, 792) },
        encode: async () => null,
      }),
    ).rejects.toThrow('picture not encoded');
  });
});
