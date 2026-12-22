// docs/specs/035-pdf-documents/reading-surface.md "The pages": one draw at a time, the page asked for last first.
import { describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PDF_PAGE_PICTURE_MAX_PIXELS,
  type PageBitmap,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { pdfPageDrawer, pictureScale } from './pdf-page-drawer';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);

const bitmap = (index: number): PageBitmap => ({
  width: index,
  height: 1,
  rgba: new Uint8ClampedArray(4),
  toView: [1, 0, 0, 1, 0, 0],
});

function engine() {
  const asked: number[] = [];
  const waiting: (() => void)[] = [];
  return {
    asked,
    // Finishes the draw under way.
    finish: () => waiting.shift()?.(),
    drawPage: (index: number) => {
      asked.push(index);
      return new Promise<PageBitmap | null>((resolve) =>
        waiting.push(() => resolve(index === 13 ? null : bitmap(index))),
      );
    },
    // A tile is asked as its page plus a hundred.
    drawTile: (index: number) => {
      asked.push(100 + index);
      return new Promise<PageBitmap | null>((resolve) =>
        waiting.push(() => resolve(bitmap(100 + index))),
      );
    },
  };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve));

describe('the page drawer', () => {
  // opening.md "Damaged files": what waits for the first page to show is told once its picture is drawn.
  it('settles firstDrawn on the first page picture drawn, never a thumbnail, a tile or a page not drawn', async () => {
    const pdf = engine();
    const drawer = pdfPageDrawer(pdf);
    let told = false;
    void drawer.firstDrawn().then(() => (told = true));
    const thumbnail = drawer.drawThumbnail(4, 0.2, 'panel');
    pdf.finish();
    await thumbnail;
    const tile = drawer.drawTile('t', 2, 1, 0, { x: 0, y: 0, width: 1, height: 1 });
    pdf.finish();
    await tile;
    const notDrawn = drawer.draw(13, 1);
    pdf.finish();
    await notDrawn;
    await tick();
    expect(told).toBe(false);
    const page = drawer.draw(1, 1);
    pdf.finish();
    await page;
    await tick();
    expect(told).toBe(true);
    // Asked after it, it is already settled.
    await drawer.firstDrawn();
  });

  // reading-surface.md "Thumbnails": drawn on the one line, behind every page and tile.
  it('draws a thumbnail only once no page or tile waits, the latest asked first', async () => {
    const pdf = engine();
    const drawer = pdfPageDrawer(pdf);
    const page = drawer.draw(1, 1);
    const thumbnails = [5, 6].map((index) => drawer.drawThumbnail(index, 0.2, 'panel'));
    const later = drawer.draw(2, 1);
    expect(pdf.asked).toEqual([1]);
    for (let step = 0; step < 4; step += 1) {
      pdf.finish();
      await tick();
    }
    expect(pdf.asked).toEqual([1, 2, 6, 5]);
    expect((await Promise.all([page, later, ...thumbnails])).map((b) => b?.width)).toEqual([
      1, 2, 5, 6,
    ]);
  });

  it('draws a thumbnail upright, at once when nothing else is drawn', async () => {
    const turns: unknown[] = [];
    const drawer = pdfPageDrawer({
      drawPage: async (index, scale, turn) => {
        turns.push([index, scale, turn]);
        return bitmap(index);
      },
      drawTile: async () => null,
    });
    await drawer.drawThumbnail(3, 0.25, 'panel');
    expect(turns).toEqual([[3, 0.25, 0]]);
  });

  it('gives up a thumbnail still waiting, never drawing it', async () => {
    const pdf = engine();
    const drawer = pdfPageDrawer(pdf);
    void drawer.draw(1, 1);
    const gone = drawer.drawThumbnail(5, 0.2, 'panel');
    drawer.forgetThumbnail(5, 'panel');
    expect(await gone).toBeNull();
    pdf.finish();
    await tick();
    expect(pdf.asked).toEqual([1]);
  });

  it('keeps the panel’s and the grid’s thumbnails of one page apart, neither giving up the other', async () => {
    const pdf = engine();
    const drawer = pdfPageDrawer(pdf);
    void drawer.draw(1, 1);
    const panel = drawer.drawThumbnail(5, 0.2, 'panel');
    const grid = drawer.drawThumbnail(5, 0.4, 'grid');
    drawer.forgetThumbnail(5, 'panel');
    expect(await panel).toBeNull();
    pdf.finish();
    await tick();
    pdf.finish();
    expect(await grid).not.toBeNull();
    expect(pdf.asked).toEqual([1, 5]);
  });

  it('draws one page at a time, the latest asked first', async () => {
    const pdf = engine();
    const drawer = pdfPageDrawer(pdf);
    const drawn = [1, 2, 3].map((index) => drawer.draw(index, 1));
    expect(pdf.asked).toEqual([1]);
    pdf.finish();
    await tick();
    expect(pdf.asked).toEqual([1, 3]);
    pdf.finish();
    await tick();
    pdf.finish();
    expect((await Promise.all(drawn)).map((page) => page?.width)).toEqual([1, 2, 3]);
    expect(pdf.asked).toEqual([1, 3, 2]);
  });

  // "Rotate view": the engine draws the page turned, upright unless asked.
  it('asks the engine for the page turned as asked', async () => {
    const turns: unknown[] = [];
    const drawer = pdfPageDrawer({
      drawPage: async (_index, _scale, turned) => {
        turns.push(turned);
        return null;
      },
      drawTile: async () => null,
    });
    await drawer.draw(1, 1, 3);
    await drawer.draw(1, 1);
    expect(turns).toEqual([3, 0]);
  });

  // "Tiles": in the same line as the pages, the latest asked first; one given up is never drawn.
  it('draws tiles in the same line as the pages, and never one given up', async () => {
    const pdf = engine();
    const drawer = pdfPageDrawer(pdf);
    const rect = { x: 0, y: 0, width: 8, height: 8 };
    void drawer.draw(1, 1);
    const kept = drawer.drawTile('t1', 2, 4, 0, rect);
    const dropped = drawer.drawTile('t2', 3, 4, 0, rect);
    drawer.forgetTile('t2');
    expect(await dropped).toBeNull();
    pdf.finish();
    await tick();
    pdf.finish();
    expect((await kept)?.width).toBe(102);
    expect(pdf.asked).toEqual([1, 102]);
  });

  it('never draws a page given up before its turn', async () => {
    const pdf = engine();
    const drawer = pdfPageDrawer(pdf);
    const first = drawer.draw(1, 1);
    const passed = drawer.draw(2, 1);
    drawer.forget(2);
    drawer.forget(7);
    expect(await passed).toBeNull();
    pdf.finish();
    expect((await first)?.width).toBe(1);
    await tick();
    expect(pdf.asked).toEqual([1]);
  });

  it('takes a page asked again in its earlier ask’s place', async () => {
    const pdf = engine();
    const drawer = pdfPageDrawer(pdf);
    void drawer.draw(1, 1);
    const earlier = drawer.draw(2, 1);
    const later = drawer.draw(2, 2);
    expect(await earlier).toBeNull();
    pdf.finish();
    await tick();
    pdf.finish();
    expect((await later)?.width).toBe(2);
    expect(pdf.asked).toEqual([1, 2]);
  });

  it('answers a page that cannot be drawn with nothing, and goes on', async () => {
    const pdf = engine();
    const drawer = pdfPageDrawer(pdf);
    const bad = drawer.draw(13, 1);
    pdf.finish();
    expect(await bad).toBeNull();
    const good = drawer.draw(4, 1);
    pdf.finish();
    expect((await good)?.width).toBe(4);
  });

  // A draw the engine refuses (a stopped worker) answers nothing and is logged; the line goes on, never stalled.
  it('answers a draw the engine refuses with nothing, logs it, and goes on', async () => {
    let refuse = true;
    const drawer = pdfPageDrawer({
      drawPage: async (index: number) => {
        if (refuse) throw new Error('stopped');
        return bitmap(index);
      },
      drawTile: async () => null,
    });
    expect(await drawer.draw(2, 1)).toBeNull();
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] draw-failed key=page:2', expect.any(Error));
    refuse = false;
    expect((await drawer.draw(4, 1))?.width).toBe(4);
  });
});

// "Limits": PDF_PAGE_PICTURE_MAX_PIXELS bounds the whole-page picture.
describe('pictureScale', () => {
  const letter: PageInfo = {
    name: PageName.ofObject(3),
    width: 612,
    height: 792,
    rotation: 0,
    label: null,
  };

  it('draws at what the screen asks while the picture fits', () => {
    expect(pictureScale(letter, 96 / 72, 2)).toBeCloseTo(2.667, 3);
  });

  it('cuts the scale so the picture stays within the limit', () => {
    const scale = pictureScale(letter, 8, 2);
    expect(scale).toBeLessThan(16);
    expect(612 * 792 * scale * scale).toBeCloseTo(PDF_PAGE_PICTURE_MAX_PIXELS, -2);
  });

  // reading-surface.md "The pages": a picture's pixels, once shown, go back to the engine to be drawn into again.
  it('hands a picture’s pixels back to an engine that takes them, and to none that does not', () => {
    const givePixels = vi.fn(async () => {});
    const drawn = bitmap(1);
    pdfPageDrawer({ ...engine(), givePixels }).givePixels(drawn);
    expect(givePixels).toHaveBeenCalledWith(drawn.rgba);
    expect(() => pdfPageDrawer(engine()).givePixels(drawn)).not.toThrow();
  });
});
