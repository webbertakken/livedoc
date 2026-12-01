import { describe, expect, it } from 'vitest';
import { book } from '../testing/book';
import { cellKey, type SheetLayout } from '../sheet';
import { resolvePrint, type PrintSettings } from './print-settings';
import { PX_PER_POINT, sheetObjectsReach, sheetPrintLayout } from './print-pages';

// docs/specs/029-sheets/files-and-print.md "Print", D595. A4 portrait, Normal margins: 494.2 pt by 734 pt of room,
// 658.9 px by 978.7 px at 100%: five 120 px columns across, thirty-four 28 px rows down.
const ROOM_W = (595 - 100.8) * PX_PER_POINT;
const ROOM_H = (842 - 108) * PX_PER_POINT;

function sheetWith(lastCell: string, shape: (layout: SheetLayout) => SheetLayout = (l) => l) {
  const b = book({ A1: 'a', [lastCell]: 'z' }, { rows: 60, cols: 20 });
  const sheet = b.sheets[0]!;
  const next = { ...sheet, layout: shape(sheet.layout) };
  b.wb.updateSheet(next, []);
  return { wb: b.wb, id: sheet.id, layout: next.layout };
}

const print = (settings: PrintSettings = {}) =>
  resolvePrint({ paper: 'a4', scale: 'normal', ...settings }, 'en-GB');

const span = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('sheetPrintLayout', () => {
  it('cuts whole columns across and whole rows down, down then over (D595)', () => {
    const { wb, id } = sheetWith('L40');
    const laid = sheetPrintLayout(wb, id, print())!;
    expect(laid.scale).toBe(1);
    expect(laid.pageCount).toBe(6);
    expect(laid.pages.map((p) => [p.rows[0], p.rows.at(-1), p.cols[0], p.cols.at(-1)])).toEqual([
      [0, 33, 0, 4],
      [34, 39, 0, 4],
      [0, 33, 5, 9],
      [34, 39, 5, 9],
      [0, 33, 10, 11],
      [34, 39, 10, 11],
    ]);
  });

  it('names the row and column band of each page', () => {
    const { wb, id } = sheetWith('L40');
    const laid = sheetPrintLayout(wb, id, print())!;
    expect(laid.pages.map((p) => [p.band.r, p.band.c])).toEqual([
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [0, 2],
      [1, 2],
    ]);
  });

  it('reaches the last cell a chart or an image over cells covers (D701)', () => {
    const { wb, id } = sheetWith('B2', (layout) => ({
      ...layout,
      objects: [
        {
          id: 'img1',
          kind: 'image',
          at: { r: layout.rows[3]!, c: layout.cols[1]!, dx: 10, dy: 0 },
          width: 400,
          height: 60,
          imageId: 'pic',
        },
      ],
    }));
    const laid = sheetPrintLayout(wb, id, print())!;
    // 10 + 400 px from B's left edge ends in E (120 px columns); 60 px from row 4's top ends in row 6.
    expect(laid.pages[0]!.cols.at(-1)).toBe(4);
    expect(laid.pages[0]!.rows.at(-1)).toBe(5);
    expect(sheetObjectsReach(wb, id)).toEqual({ lastRow: 5, lastCol: 4 });
  });

  it('reaches nothing without objects, and past hidden lines', () => {
    const { wb, id } = sheetWith('B2');
    expect(sheetObjectsReach(wb, id)).toBeNull();
    const hidden = sheetWith('B2', (layout) => ({
      ...layout,
      hiddenCols: [layout.cols[2]!],
      objects: [
        {
          id: 'img1',
          kind: 'image',
          at: { r: layout.rows[0]!, c: layout.cols[1]!, dx: 0, dy: 0 },
          width: 130,
          height: 10,
          imageId: 'pic',
        },
      ],
    }));
    // C is hidden: 130 px from B's left edge runs through B and ends in D.
    expect(sheetObjectsReach(hidden.wb, hidden.id)).toEqual({ lastRow: 0, lastCol: 3 });
  });

  it('goes over then down when the settings say', () => {
    const { wb, id } = sheetWith('L40');
    const laid = sheetPrintLayout(wb, id, print({ order: 'over' }))!;
    expect(laid.pages.map((p) => [p.rows[0], p.cols[0]])).toEqual([
      [0, 0],
      [0, 5],
      [0, 10],
      [34, 0],
      [34, 5],
      [34, 10],
    ]);
  });

  it('scales to fit the width, the height or the page, and never enlarges', () => {
    const { wb, id } = sheetWith('L40');
    const width = sheetPrintLayout(wb, id, print({ scale: 'width' }))!;
    expect(width.scale).toBeCloseTo(ROOM_W / (12 * 120));
    expect(width.pages.every((p) => p.cols.length === 12)).toBe(true);
    const height = sheetPrintLayout(wb, id, print({ scale: 'height' }))!;
    expect(height.scale).toBeCloseTo(ROOM_H / (40 * 28));
    expect(height.pages.every((p) => p.rows.length === 40)).toBe(true);
    const page = sheetPrintLayout(wb, id, print({ scale: 'page' }))!;
    expect(page.scale).toBeCloseTo(Math.min(ROOM_W / 1440, ROOM_H / 1120));
    expect(page.pageCount).toBe(1);
    const custom = sheetPrintLayout(wb, id, print({ scale: { percent: 50 } }))!;
    expect(custom.scale).toBe(0.5);
    expect(custom.pages[0]!.cols).toHaveLength(10);
    const small = sheetWith('B2');
    expect(sheetPrintLayout(small.wb, small.id, print({ scale: 'page' }))!.scale).toBe(1);
  });

  it('repeats the frozen rows and columns on every page, or prints them once', () => {
    const { wb, id } = sheetWith('L40', (l) => ({ ...l, frozenRows: 2, frozenCols: 1 }));
    const laid = sheetPrintLayout(wb, id, print())!;
    expect(
      laid.pages.every((p) => p.repeatRows.join() === '0,1' && p.repeatCols.join() === '0'),
    ).toBe(true);
    // The room left after them: four columns of 120 px, thirty-two rows of 28 px.
    expect(laid.pages[0]!.cols).toEqual(span(1, 4));
    expect(laid.pages[0]!.rows).toEqual(span(2, 33));
    const once = sheetPrintLayout(wb, id, print({ repeatRows: false, repeatCols: false }))!;
    expect(once.pages[0]!.repeatRows).toEqual([]);
    expect(once.pages[0]!.rows[0]).toBe(0);
    expect(once.pages[0]!.cols[0]).toBe(0);
  });

  it('leaves hidden lines out and prints a line too big for the page alone', () => {
    const { wb, id, layout } = sheetWith('F3', (l) => ({
      ...l,
      hiddenCols: [l.cols[1]!],
      colSize: { [l.cols[3]!]: 2000 },
    }));
    expect(layout.cols).toHaveLength(20);
    const laid = sheetPrintLayout(wb, id, print())!;
    expect(laid.pages.map((p) => p.cols)).toEqual([[0, 2], [3], [4, 5]]);
  });

  it('starts a page at each custom break, and splits a page still too big where it runs out (D598)', () => {
    const { wb, id, layout } = sheetWith('L40', (l) => ({
      ...l,
      print: { breaks: { rows: [l.rows[10]!], cols: [l.cols[2]!, l.cols[9]!] } },
    }));
    const laid = sheetPrintLayout(wb, id, print())!;
    expect(laid.bands.rows.map((b) => [b[0], b.at(-1)])).toEqual([
      [0, 9],
      [10, 39],
    ]);
    expect(laid.bands.cols.map((b) => [b[0], b.at(-1)])).toEqual([
      [0, 1],
      [2, 6],
      [7, 8],
      [9, 11],
    ]);
    expect(laid.pageCount).toBe(8);
    // Breaks the view drafts win over the sheet's own; ids no longer on the sheet are let be.
    const drafted = sheetPrintLayout(wb, id, print(), {
      breaks: { rows: [layout.rows[30]!, 'gone'] },
    })!;
    expect(drafted.bands.rows.map((b) => b[0])).toEqual([0, 30]);
    expect(drafted.bands.cols.map((b) => b[0])).toEqual([0, 5, 10]);
  });

  it('applies a fit before the custom breaks, and moves a break on a hidden line to the next shown', () => {
    const { wb, id } = sheetWith('L40', (l) => ({
      ...l,
      hiddenRows: [l.rows[5]!, l.rows[6]!],
      print: { breaks: { rows: [l.rows[5]!, l.rows[0]!] } },
    }));
    const laid = sheetPrintLayout(wb, id, print({ scale: 'page' }))!;
    expect(laid.scale).toBeLessThan(1);
    expect(laid.bands.rows.map((b) => b[0])).toEqual([0, 7]);
  });

  it('takes no break in the frozen lines a page repeats, nor outside the area', () => {
    const { wb, id } = sheetWith('L40', (l) => ({
      ...l,
      frozenRows: 3,
      print: { breaks: { rows: [l.rows[1]!, l.rows[20]!, l.rows[50]!] } },
    }));
    const laid = sheetPrintLayout(wb, id, print())!;
    expect(laid.bands.rows.map((b) => b[0])).toEqual([3, 20]);
    const area = sheetPrintLayout(wb, id, print(), { area: { r1: 22, c1: 0, r2: 30, c2: 1 } })!;
    expect(area.bands.rows).toEqual([span(22, 30)]);
  });

  it('lists the notes of the cells it prints, row by row, with Show Notes alone (D599)', () => {
    const { wb, id, layout } = sheetWith('L40', (l) => ({ ...l, hiddenRows: [l.rows[2]!] }));
    const sheet = wb.sheet(id)!;
    const note = (r: number, c: number, text: string) =>
      sheet.cells.set(cellKey(layout.rows[r]!, layout.cols[c]!), { note: text });
    note(5, 3, 'later');
    note(1, 7, 'first');
    note(2, 0, 'hidden row');
    note(5, 1, 'same row, left');
    note(3, 3, '   ');
    expect(sheetPrintLayout(wb, id, print())!.notes).toEqual([]);
    expect(sheetPrintLayout(wb, id, print({ notes: true }))!.notes).toEqual([
      { r: 1, c: 7, text: 'first' },
      { r: 5, c: 1, text: 'same row, left' },
      { r: 5, c: 3, text: 'later' },
    ]);
    const area = { r1: 4, c1: 2, r2: 9, c2: 5 };
    expect(sheetPrintLayout(wb, id, print({ notes: true }), { area })!.notes).toEqual([
      { r: 5, c: 3, text: 'later' },
    ]);
  });

  it('prints only the area asked for', () => {
    const { wb, id } = sheetWith('L40');
    const laid = sheetPrintLayout(wb, id, print(), { area: { r1: 4, c1: 2, r2: 6, c2: 3 } })!;
    expect(laid.pages).toEqual([
      {
        sheetId: id,
        rows: [4, 5, 6],
        cols: [2, 3],
        repeatRows: [],
        repeatCols: [],
        band: { r: 0, c: 0 },
      },
    ]);
  });

  it('prints one empty page for a sheet with nothing in it', () => {
    const b = book({}, { rows: 5, cols: 5 });
    const id = b.sheets[0]!.id;
    expect(sheetPrintLayout(b.wb, id, print())).toEqual({
      sheetId: id,
      scale: 1,
      pageCount: 1,
      pages: [
        { sheetId: id, rows: [], cols: [], repeatRows: [], repeatCols: [], band: { r: 0, c: 0 } },
      ],
      bands: { rows: [], cols: [] },
      notes: [],
    });
    expect(sheetPrintLayout(b.wb, 'nope', print())).toBeNull();
  });

  it('counts the pages but lists none past the budget', () => {
    const { wb, id } = sheetWith('L40');
    expect(sheetPrintLayout(wb, id, print(), { budget: 5 })).toMatchObject({
      pageCount: 6,
      pages: [],
    });
  });
});
