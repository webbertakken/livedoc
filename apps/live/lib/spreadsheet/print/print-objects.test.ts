// docs/specs/029-sheets/files-and-print.md "Print", D701: a sheet's charts and images over cells on its printed pages,
// each page printing the part over its cells.
import { describe, expect, it } from 'vitest';
import {
  emptySheet,
  resolvePrint,
  rowHeights,
  sheetPrintLayout,
  Workbook,
  type PrintSettings,
  type SheetChart,
  type SheetImage,
  type SheetLayout,
} from '@livedoc/sheets';
import { sheetChartSvg } from '@livedoc/plan-art';
import { printObjects } from './print-objects';

const ROWS = Array.from({ length: 60 }, (_, i) => `row${i}`);
const COLS = Array.from({ length: 20 }, (_, i) => `col${i}`);
// A4, Normal margins: the block starts 0.7 in from the left and 0.75 in from the top.
const LEFT = 50.4;
const TOP = 54;
// Sheet px to points at 100%.
const pt = (px: number) => px * 0.75;

const image = (r: number, c: number, more: Partial<SheetImage> = {}): SheetImage => ({
  id: 'pic1',
  kind: 'image',
  at: { r: ROWS[r]!, c: COLS[c]!, dx: 0, dy: 0 },
  width: 100,
  height: 50,
  imageId: 'gallery-1',
  ...more,
});

function sheetOf(layout: Partial<SheetLayout>): Workbook {
  const sheet = emptySheet({
    id: 'sheetA',
    tabId: 'tabA',
    title: 'Costs',
    layout: { rows: ROWS, cols: COLS, ...layout },
  });
  return new Workbook({ sheets: [sheet], locale: 'en-GB' });
}

function pages(wb: Workbook, settings: PrintSettings = {}) {
  const resolved = resolvePrint({ paper: 'a4', scale: 'normal', ...settings }, 'en-GB');
  const laid = sheetPrintLayout(wb, 'sheetA', resolved, { font: 'Arial' })!;
  return laid.pages.map((page) => ({
    page,
    objects: printObjects({ wb, page, scale: laid.scale, font: 'Arial', left: LEFT, top: TOP }),
  }));
}

describe('printObjects', () => {
  it('places an image where it sits over the cells, whole, at the print scale', () => {
    const wb = sheetOf({
      objects: [image(1, 2, { at: { r: ROWS[1]!, c: COLS[2]!, dx: 10, dy: 5 } })],
    });
    const [first] = pages(wb);
    const rowTall = rowHeights(wb, 'sheetA', 'Arial')(ROWS[0]!);
    expect(first!.objects).toHaveLength(1);
    const object = first!.objects[0]!;
    expect(object.draw).toEqual({ kind: 'image', imageId: 'gallery-1', fit: 'fill' });
    expect(object.box.x).toBeCloseTo(LEFT + pt(240 + 10));
    expect(object.box.y).toBeCloseTo(TOP + pt(rowTall + 5));
    expect(object.box.width).toBeCloseTo(pt(100));
    expect(object.box.height).toBeCloseTo(pt(50));
    expect(object.clip).toEqual(object.box);
  });

  it('prints the part over each page where a page break crosses it', () => {
    // Twelve columns print five to a page; the image runs from 60 px into E over into F.
    const wb = sheetOf({
      objects: [image(0, 4, { at: { r: ROWS[0]!, c: COLS[4]!, dx: 60, dy: 0 }, width: 120 })],
    });
    const drawn = pages(wb);
    const first = drawn.find((p) => p.page.band.c === 0 && p.page.band.r === 0)!;
    const second = drawn.find((p) => p.page.band.c === 1 && p.page.band.r === 0)!;
    expect(first.page.cols).toEqual([0, 1, 2, 3, 4]);
    expect(first.objects[0]!.clip.x).toBeCloseTo(LEFT + pt(540));
    expect(first.objects[0]!.clip.width).toBeCloseTo(pt(60));
    expect(second.objects[0]!.box.x).toBeCloseTo(LEFT + pt(-60));
    expect(second.objects[0]!.clip.x).toBeCloseTo(LEFT);
    expect(second.objects[0]!.clip.width).toBeCloseTo(pt(60));
    expect(drawn.filter((p) => p.objects.length)).toHaveLength(2);
  });

  it('carries the part over repeated frozen rows only on the first pages', () => {
    const wb = sheetOf({
      frozenRows: 1,
      objects: [image(0, 0, { height: 40, width: 50 }), image(50, 0, { id: 'pic2' })],
    });
    const drawn = pages(wb);
    const top = drawn.filter((p) => p.page.band.r === 0);
    const below = drawn.filter((p) => p.page.band.r > 0);
    expect(top[0]!.objects.map((o) => o.id)).toEqual(['pic1-1', 'pic1-3']);
    expect(below.flatMap((p) => p.objects.map((o) => o.id))).toEqual(['pic2-3']);
  });

  it('takes no room for hidden lines, and leaves out an object whose anchor is gone', () => {
    const wb = sheetOf({
      hiddenCols: [COLS[0]!],
      objects: [
        image(0, 2),
        image(0, 1, { id: 'gone', at: { r: 'nope', c: COLS[1]!, dx: 0, dy: 0 } }),
      ],
    });
    const [first] = pages(wb);
    expect(first!.objects.map((o) => o.box.x)).toEqual([LEFT + pt(120)]);
  });

  it('draws images under charts, and a chart as an SVG of its card', () => {
    const chart: SheetChart = {
      id: 'chart1',
      kind: 'chart',
      at: { r: ROWS[0]!, c: COLS[0]!, dx: 0, dy: 0 },
      width: 300,
      height: 200,
      type: 'column',
    };
    const wb = sheetOf({ objects: [chart, image(0, 0)] });
    const [first] = pages(wb);
    expect(first!.objects.map((o) => o.draw.kind)).toEqual(['image', 'chart']);
    const svg = sheetChartSvg(wb, 'sheetA', chart);
    expect(svg).toContain('viewBox="0 0 300 200"');
    expect(svg).not.toContain('@import');
  });
});
