// docs/specs/029-sheets/files-and-print.md "Print" (D595): a page's cells drawn as the grid draws them, in the
// printable area at the print's scale, the header and footer in the margins.
import { describe, expect, it } from 'vitest';
import {
  applySheetWrite,
  emptySheet,
  NOBODY,
  resolvePrint,
  sheetPrintLayout,
  Workbook,
  type CellFormat,
  type PrintSettings,
  type Sheet,
  type SheetLayout,
} from '@livedoc/sheets';
import type { LaidOutItem, LaidOutText } from '@livedoc/pdf-documents/laid-out';
import { fitted, printPageItems, turnedText, type PrintMeasure } from './print-page-items';
import { PRINT_BAND_PT } from './print-bands';
import { gridLines } from './print-grid-lines';

const ROWS = ['r1', 'r2', 'r3'];
const COLS = ['c1', 'c2', 'c3'];

function book(
  cells: Record<string, { s?: string; f?: CellFormat }>,
  layout: Partial<SheetLayout> = {},
): Workbook {
  let sheet: Sheet = emptySheet({
    id: 'sheetA',
    tabId: 'tabA',
    title: 'Costs',
    layout: { rows: ROWS, cols: COLS, ...layout },
  });
  sheet = applySheetWrite(
    sheet,
    {
      kind: 'cells',
      cells: Object.entries(cells).map(([at, cell]) => ({
        r: `r${at[1]}`,
        c: `c${at.charCodeAt(0) - 64}`,
        ...(cell.s ? { i: { s: cell.s } } : {}),
        ...(cell.f ? { f: cell.f } : {}),
      })),
    },
    { now: 0, by: NOBODY },
  ).sheet;
  return new Workbook({ sheets: [sheet], locale: 'en-GB' });
}

// Every character half its font size wide.
const measure: PrintMeasure = (text, font) => [...text].length * font.px * 0.5;
const fields = { title: 'Budget', sheet: 'Costs', date: '29/11/2026', time: '20:00' };

function draw(wb: Workbook, settings: PrintSettings = {}) {
  const resolved = resolvePrint({ paper: 'a4', scale: 'normal', ...settings }, 'en-GB');
  const laid = sheetPrintLayout(wb, 'sheetA', resolved, { font: 'Arial' })!;
  return printPageItems({
    wb,
    page: laid.pages[0]!,
    resolved,
    scale: laid.scale,
    font: 'Arial',
    number: 1,
    count: laid.pageCount,
    fields,
    measure,
  });
}

const texts = (items: readonly LaidOutItem[]) =>
  items.filter((item): item is LaidOutText => item.kind === 'text');

describe('printPageItems', () => {
  it('lists its images over cells for the app to draw, over the cells and under the bands (D701)', () => {
    const wb = book(
      { A1: { s: 'Rent' } },
      {
        objects: [
          {
            id: 'pic1',
            kind: 'image',
            at: { r: 'r2', c: 'c2', dx: 0, dy: 0 },
            width: 40,
            height: 20,
            imageId: 'gallery-1',
          },
        ],
      },
    );
    const drawn = draw(wb, { head: { l: '{title}' } });
    expect(drawn.objects.map((object) => object.draw)).toEqual([
      { kind: 'image', imageId: 'gallery-1', fit: 'fill' },
    ]);
    const bands = texts(drawn.page.items).filter((t) => t.text === 'Budget');
    expect(bands).toHaveLength(1);
    expect(drawn.page.items.indexOf(bands[0]!)).toBeGreaterThanOrEqual(drawn.objectsAt);
    expect(texts(drawn.page.items.slice(0, drawn.objectsAt)).map((t) => t.text)).toEqual(['Rent']);
  });

  it('draws a cell’s text at its place in the printable area, in its font, in points', () => {
    const drawn = draw(
      book({ A1: { s: 'Rent' }, B2: { s: 'Food', f: { b: true, fc: '#ff0000' } } }),
    );
    expect(drawn.page).toMatchObject({ width: 595, height: 842 });
    const [rent, food] = texts(drawn.page.items);
    // A1: the left margin plus the cell's padding, 4 px; 13 px text, its baseline a third of it below the middle.
    expect(rent).toMatchObject({ text: 'Rent', x: 50.4 + 3, size: 9.75, colour: '#000000' });
    expect(rent!.baseline).toBeCloseTo(54 + (14 + 13 / 3) * 0.75);
    expect(rent!.width).toBeCloseTo(4 * 6.5 * 0.75);
    expect(food).toMatchObject({ text: 'Food', colour: '#ff0000', x: 50.4 + (120 + 4) * 0.75 });
    expect(food!.face).not.toBe(rent!.face);
    expect(drawn.faces.map((face) => face.id)).toEqual([rent!.face, food!.face]);
    expect(drawn.faces[1]!.bold).toBe(true);
  });

  it('places right and centred text, and fills and borders the cell', () => {
    const drawn = draw(
      book({
        A1: { s: '12', f: { ha: 'r', bg: '#00ff00', bb: { w: 2, s: 'solid', c: '#0000ff' } } },
        B1: { s: 'Mid', f: { ha: 'c' } },
      }),
    );
    const [twelve, mid] = texts(drawn.page.items);
    expect(twelve!.x).toBeCloseTo(50.4 + (120 - 4 - 13) * 0.75);
    expect(mid!.x).toBeCloseTo(50.4 + (120 + 60 - 9.75) * 0.75);
    expect(drawn.page.items).toContainEqual({
      kind: 'box',
      x: 50.4,
      y: 54,
      width: 90,
      height: 21,
      colour: '#00ff00',
    });
    expect(drawn.page.items).toContainEqual({
      kind: 'line',
      x1: 50.4,
      y1: 75,
      x2: 140.4,
      y2: 75,
      width: 1.5,
      colour: '#0000ff',
    });
  });

  it('draws gridlines unless the settings hide them, fills under them and words over them', () => {
    const wb = book({ A1: { s: 'a', f: { bg: '#eeeeee' } }, C3: { s: 'z' } });
    const kinds = draw(wb).page.items.map((item) => item.kind);
    expect(kinds.indexOf('box')).toBeLessThan(kinds.indexOf('line'));
    expect(kinds.lastIndexOf('line')).toBeLessThan(kinds.indexOf('text'));
    // Four vertical and four horizontal lines round a 3 by 3 block.
    expect(kinds.filter((kind) => kind === 'line')).toHaveLength(8);
    expect(draw(wb, { grid: false }).page.items.some((item) => item.kind === 'line')).toBe(false);
  });

  it('cuts text that runs into a filled neighbour, and lets it run over empty ones', () => {
    const long = 'x'.repeat(40);
    const over = texts(draw(book({ A1: { s: long }, C3: { s: 'z' } })).page.items)[0]!;
    expect(over.text).toBe(long);
    const cut = texts(
      draw(book({ A1: { s: long }, B1: { s: 'b' }, C3: { s: 'z' } })).page.items,
    )[0]!;
    // 112 px of room at 6.5 px a character.
    expect(cut.text).toBe('x'.repeat(17));
  });

  it('centres the block on the page when the settings say', () => {
    const drawn = draw(book({ A1: { s: 'a' }, C3: { s: 'z' } }), { align: { h: 'c', v: 'm' } });
    const [a] = texts(drawn.page.items);
    expect(a!.x).toBeCloseTo((595 - 360 * 0.75) / 2 + 3);
  });

  it('fills the header and footer fields in the margins', () => {
    const drawn = draw(book({ A1: { s: 'a' } }), {
      head: { l: '{title}', c: '{sheet}', r: '{date} {time}' },
      foot: { r: '{page} of {pages}' },
    });
    const bands = texts(drawn.page.items).slice(1);
    expect(bands.map((t) => t.text)).toEqual(['Budget', 'Costs', '29/11/2026 20:00', '1 of 1']);
    expect(bands[0]).toMatchObject({ x: 50.4, size: PRINT_BAND_PT });
    expect(bands[0]!.baseline).toBeCloseTo(27 + 3);
    expect(bands[3]!.baseline).toBeCloseTo(842 - 27 + 3);
    expect(bands[3]!.x + bands[3]!.width).toBeCloseTo(595 - 50.4);
  });

  it('draws a page of a sheet it no longer holds with only its bands', () => {
    const wb = book({});
    const resolved = resolvePrint({ foot: { c: '{page}' } }, 'en-GB');
    const drawn = printPageItems({
      wb,
      page: {
        sheetId: 'gone',
        rows: [0],
        cols: [0],
        repeatRows: [],
        repeatCols: [],
        band: { r: 0, c: 0 },
      },
      resolved,
      scale: 1,
      font: 'Arial',
      number: 3,
      count: 4,
      fields,
      measure,
    });
    expect(texts(drawn.page.items).map((t) => t.text)).toEqual(['3']);
  });
});

// formatting.md "Alignment, wrapping, rotation": turned text prints at its angle, placed as the grid places it.
describe('turnedText', () => {
  it('centres each line in the turned box the alignment places, turned about its middle', () => {
    const cell = { align: 'l' as const, valign: 'b' as const, turn: { deg: 90, w: 16, h: 40 } };
    const box = { x: 0, y: 0, w: 100, h: 60 };
    const [line] = turnedText(cell, box, ['ab'], 16, () => 20);
    expect(line!.x).toBeCloseTo(16);
    expect(line!.baseline).toBeCloseTo(48);
    expect(line!.width).toBe(20);
    const level = turnedText(
      { ...cell, turn: { deg: 0, w: 20, h: 16 } },
      box,
      ['ab', ''],
      16,
      () => 20,
    );
    expect(level).toHaveLength(1);
    expect(level[0]!.x).toBeCloseTo(4);
  });
});

describe('gridLines', () => {
  it('leaves out the edges inside a merged cell', () => {
    const xs = [0, 10, 20];
    const ys = [0, 5, 10];
    const lines = gridLines([{ r: 0, c: 0, colSpan: 2 }], xs, ys);
    // The middle vertical edge only in the second row.
    expect(lines.filter(([x1, , x2]) => x1 === 10 && x2 === 10)).toEqual([[10, 5, 10, 10]]);
    expect(lines).toHaveLength(6);
  });
});

describe('fitted', () => {
  it('keeps what fits', () => {
    const width = (text: string) => text.length * 2;
    expect(fitted('abcdef', 7, width)).toBe('abc');
    expect(fitted('abc', 6, width)).toBe('abc');
    expect(fitted('abc', 1, width)).toBe('');
  });
});
