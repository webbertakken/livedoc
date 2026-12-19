// organising-pages.md "Rotating, cropping and resizing": the engine shows each page within its crop box, reads its
// boxes as shown, and finds the bounds of what is drawn on its sheet for Remove white margins.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PageInfo, PdfEngine, PdfOpened } from '../engine-contract';
import { PDF, PdfNumber, type PDFPage } from '@libpdf/core';
import { PdfLiveChanges } from '../live-changes';
import type { PageName } from '../page-name';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { boxedPdf, readerWasm } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
let names: PageName[];
const logged: string[] = [];

const pagesOf = (result: PdfOpened): readonly PageInfo[] => {
  if (!result.ok) throw new Error('the fixture did not open');
  return result.pages;
};

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
  names = pagesOf(await engine.open(boxedPdf())).map(({ name }) => name);
});

describe('a page’s boxes in the engine', () => {
  it('reads each page’s sheet, inherited or not, its crop box and its own other boxes', async () => {
    const [first, second, third, none] = await engine.pageBoxes([0, 1, 2, 9]);
    expect(first).toEqual({
      media: [0, 0, 600, 800],
      crop: [0, 0, 600, 800],
      trim: [10, 10, 590, 790],
      bleed: null,
      art: null,
    });
    expect(second?.media).toEqual([0, 0, 600, 800]);
    expect(second?.crop).toEqual([50, 50, 550, 750]);
    expect(third?.trim).toBeNull();
    expect(none).toBeNull();
  });

  it('shows a page within its crop box, cut to its sheet, and within its own again', async () => {
    const shown = await engine.arrangePages(names, {
      crops: new Map([
        [names[0]!, [100, 100, 400, 500] as const],
        [names[1]!, [0, 0, 600, 800] as const],
      ]),
    });
    expect(shown?.map(({ width, height }) => [width, height])).toEqual([
      [300, 400],
      // Turned a quarter: its sides swap.
      [800, 600],
      [600, 800],
    ]);
    expect(logged).toContain(
      '[pdf] pages-arranged count=3 moved=0 deleted=0 turned=0 cropped=2 inserted=0',
    );
    // The page's space stays: a point of it is shown where the crop box's corner leaves it.
    expect((await engine.pageMatrix(0))?.slice(4)).toEqual([-100, 500]);
    expect((await engine.pageBoxes([0]))[0]?.crop).toEqual([100, 100, 400, 500]);
    // The same crops again change nothing.
    await engine.arrangePages(names, {
      crops: new Map([
        [names[0]!, [100, 100, 400, 500] as const],
        [names[1]!, [0, 0, 600, 800] as const],
      ]),
    });
    expect(logged.at(-1)).toContain('cropped=0');
    const back = await engine.arrangePages(names, {});
    expect(back?.map(({ width, height }) => [width, height])).toEqual([
      [600, 800],
      [700, 500],
      [600, 800],
    ]);
    expect(logged.at(-1)).toContain('cropped=2');
    expect((await engine.pageBoxes([1]))[0]?.crop).toEqual([50, 50, 550, 750]);
  });

  it('finds the bounds of what is drawn on each page’s sheet, a blank page none', async () => {
    const [drawn, blank] = await engine.whiteMargins([1, 2]);
    expect(drawn).not.toBeNull();
    const [left, bottom, right, top] = drawn!;
    expect(left).toBeCloseTo(100, -0.5);
    expect(bottom).toBeCloseTo(200, -0.5);
    expect(right).toBeCloseTo(300, -0.5);
    expect(top).toBeCloseTo(400, -0.5);
    expect(blank).toBeNull();
    expect(logged).toContain('[pdf] white-margins count=2 blank=1');
    // The page is shown within its crop box again after.
    expect((await engine.pageBoxes([1]))[0]?.crop).toEqual([50, 50, 550, 750]);
    expect(await engine.whiteMargins([7])).toEqual([null]);
  });

  // organising-pages.md "In the file": a page's boxes set here are written in place of the file's own.
  it('writes each page’s boxes set here, leaving those not set as the file has them', async () => {
    const doc = PdfLiveChanges.load();
    const result = PdfChangeset.apply(doc, [
      PdfChange.setPageBox(names[0]!, null, 'crop', [100, 100, 400, 500])!,
      PdfChange.setPageBox(names[2]!, null, 'bleed', [0, 0, 300, 300])!,
    ]);
    expect(result.ok).toBe(true);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    expect(baked.kind).toBe('rewrite');
    const written = await PDF.load(baked.bytes);
    const [first, second, third] = written.getPages();
    const box = (page: PDFPage | undefined, key: string) =>
      page?.dict
        .getArray(key)
        ?.toArray()
        .map((n) => (n instanceof PdfNumber ? n.value : null));
    expect(box(first, 'CropBox')).toEqual([100, 100, 400, 500]);
    expect(box(first, 'TrimBox')).toEqual([10, 10, 590, 790]);
    expect(box(second, 'CropBox')).toEqual([50, 50, 550, 750]);
    expect(box(third, 'BleedBox')).toEqual([0, 0, 300, 300]);
    expect(box(third, 'CropBox')).toBeUndefined();
    const check = await createPdfEngine({ wasm: readerWasm() });
    expect(pagesOf(await check.open(baked.bytes)).map(({ width }) => width)).toEqual([
      300, 700, 600,
    ]);
  });

  // organising-pages.md "Rotating, cropping and resizing": Resize keeps the content at its size, centred.
  it('shows a page on a sheet of another size, then on its own again, and writes the sheet', async () => {
    const sheet = [-100, -100, 700, 900] as const;
    const shown = await engine.arrangePages(names, {
      sheets: new Map([[names[2]!, sheet]]),
    });
    expect(shown?.[2]).toMatchObject({ width: 800, height: 1000 });
    expect((await engine.pageBoxes([2]))[0]).toMatchObject({ media: sheet, crop: sheet });
    // A crop set too stands within the new sheet.
    const both = await engine.arrangePages(names, {
      sheets: new Map([[names[2]!, sheet]]),
      crops: new Map([[names[2]!, [0, 0, 300, 300] as const]]),
    });
    expect(both?.[2]).toMatchObject({ width: 300, height: 300 });
    const back = await engine.arrangePages(names, {});
    expect(back?.[2]).toMatchObject({ width: 600, height: 800 });
    expect((await engine.pageBoxes([2]))[0]?.media).toEqual([0, 0, 600, 800]);

    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [
      PdfChange.setPageBoxes(names[0]!, null, { media: sheet, crop: sheet })!,
    ]);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    const check = await createPdfEngine({ wasm: readerWasm() });
    expect(pagesOf(await check.open(baked.bytes))[0]).toMatchObject({ width: 800, height: 1000 });
  });
});
