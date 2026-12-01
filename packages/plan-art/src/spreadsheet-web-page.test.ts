// docs/specs/029-sheets/files-and-print.md "Download", Web Page (D702): a page for each sheet, its cells as a table
// with its letters and numbers, its objects over it, HTML and CSS alone, escaped, within the limit.
import { describe, expect, it } from 'vitest';
import {
  applySheetWrite,
  emptySheet,
  NOBODY,
  Workbook,
  type CellChange,
  type Sheet,
  type SheetChart,
  type SheetImage,
  type SheetLayout,
} from '@livedoc/sheets';
import {
  SHEET_WEB_PAGE_CELLS_MAX,
  spreadsheetWebPage,
  WEB_PAGE_CSS,
  webPageFileNames,
  webPagePictureIds,
} from './spreadsheet-web-page';

const rows = Array.from({ length: 30 }, (_, i) => `row${String(i).padStart(3, '0')}`);
const cols = Array.from({ length: 8 }, (_, i) => `col${String(i).padStart(3, '0')}`);
const at = (r: number, c: number) => ({ r: rows[r]!, c: cols[c]! });

function sheetOf(
  id: string,
  title: string,
  cells: CellChange[],
  layout: Partial<SheetLayout> = {},
): Sheet {
  let sheet: Sheet = emptySheet({ id, tabId: `tab-${id}`, title, layout: { rows, cols } });
  sheet = applySheetWrite(sheet, { kind: 'cells', cells }, { now: 0, by: NOBODY }).sheet;
  return { ...sheet, layout: { ...sheet.layout, ...layout } };
}
const text = (r: number, c: number, s: string, f = {}): CellChange => ({
  ...at(r, c),
  i: { s },
  f,
});
const book = (...sheets: Sheet[]) => new Workbook({ sheets, locale: 'en-GB' });
const page = (wb: Workbook, ids = ['s1'], pictures = new Map<string, string>()) => {
  const made = spreadsheetWebPage(wb, ids, { font: 'Arial', pictures });
  if (!made.ok) throw new Error('refused');
  return made.files;
};

describe('spreadsheetWebPage', () => {
  it('writes a page per sheet and the style sheet, the table under the sheet name', () => {
    const wb = book(
      sheetOf('s1', 'Costs', [text(0, 0, 'Rent'), text(2, 1, 'Food')]),
      sheetOf('s2', 'Plan', [text(0, 0, 'Go')]),
    );
    const files = page(wb, ['s1', 's2']);
    expect(files.map((f) => f.path)).toEqual(['Costs.html', 'Plan.html', 'resources/sheet.css']);
    const html = files[0]!.text;
    expect(html).toContain('<link rel="stylesheet" href="resources/sheet.css">');
    expect(html).toContain('<h1>Costs</h1>');
    // A to B, rows 1 to 3.
    expect(html.match(/<th>[A-Z]<\/th>/g)).toEqual(['<th>A</th>', '<th>B</th>']);
    expect(html.match(/<th>\d+<\/th>/g)).toEqual(['<th>1</th>', '<th>2</th>', '<th>3</th>']);
    expect(html).toContain('>Rent</td>');
    expect(html).not.toContain('<script');
    expect(files[2]!.text).toBe(WEB_PAGE_CSS);
  });

  it('leaves out hidden lines and draws a merge as one cell spanning its lines', () => {
    const wb = book(
      sheetOf('s1', 'Costs', [text(0, 0, 'Wide'), text(1, 2, 'x')], {
        hiddenCols: [cols[1]!],
        merges: [{ r1: rows[0]!, c1: cols[0]!, r2: rows[0]!, c2: cols[2]! }],
      }),
    );
    const html = page(wb)[0]!.text;
    expect(html.match(/<th>[A-Z]<\/th>/g)).toEqual(['<th>A</th>', '<th>C</th>']);
    expect(html).toMatch(/<td colspan="2"[^>]*>Wide<\/td><\/tr>/);
  });

  it('carries the formats, escapes the words, and keeps only links by an allowed scheme', () => {
    const wb = book(
      sheetOf('s1', 'Costs', [
        text(0, 0, '<b>&"', { b: true, fc: '#ff0000', bg: '#00ff00', ha: 'c' }),
        { ...at(1, 0), i: { s: 'site' }, f: { ln: 'https://example.com/?a=1&b=2' } },
        { ...at(2, 0), i: { s: 'bad' }, f: { ln: 'javascript:alert(1)' } },
      ]),
    );
    const html = page(wb)[0]!.text;
    expect(html).toContain('&lt;b&gt;&amp;&quot;');
    expect(html).toMatch(
      /font-weight:bold;color:#ff0000;background-color:#00ff00;text-align:center/,
    );
    expect(html).toContain('<a href="https://example.com/?a=1&amp;b=2"');
    expect(html).not.toContain('javascript:');
  });

  it('places images and charts over the table, and pictures by the paths given', () => {
    const image: SheetImage = {
      id: 'img1',
      kind: 'image',
      at: { ...at(1, 1), dx: 5, dy: 0 },
      width: 40,
      height: 30,
      imageId: 'g1',
      alt: 'Logo "x"',
    };
    const chart: SheetChart = {
      id: 'ch1',
      kind: 'chart',
      type: 'column',
      at: { ...at(0, 3), dx: 0, dy: 0 },
      width: 300,
      height: 200,
    };
    const gone: SheetImage = { ...image, id: 'img2', imageId: 'g2' };
    const wb = book(sheetOf('s1', 'Costs', [text(0, 0, 'a')], { objects: [image, chart, gone] }));
    expect(webPagePictureIds(wb, ['s1'], 'Arial')).toEqual(['g1', 'g2']);
    const html = page(wb, ['s1'], new Map([['g1', 'resources/picture-1.png']]))[0]!.text;
    // B's left edge is A's 120 px past the 46 px of row numbers.
    expect(html).toContain(
      '<img class="object" src="resources/picture-1.png" alt="Logo &quot;x&quot;" style="left:171px;',
    );
    expect(html.match(/class="object"/g)).toHaveLength(2);
    expect(html).toMatch(
      /<div class="object" role="img" aria-label="Chart" style="left:406px;top:22px;width:300px;height:200px"><svg/,
    );
    expect(html).not.toContain('@import');
    // The chart reaches past the filled cells: the table runs to the column under its far edge.
    expect(html.match(/<th>[A-Z]<\/th>/g)).toHaveLength(6);
  });

  it('writes an empty sheet as one empty cell', () => {
    const html = page(book(sheetOf('s1', 'Empty', [])))[0]!.text;
    expect(html.match(/<td><\/td>/g)).toHaveLength(1);
  });

  it('refuses past the most cells, counted', () => {
    const big = Array.from({ length: 1000 }, (_, i) => `r${String(i).padStart(4, '0')}`);
    const wide = Array.from({ length: 600 }, (_, i) => `c${String(i).padStart(4, '0')}`);
    let sheet: Sheet = emptySheet({
      id: 's1',
      tabId: 't',
      title: 'Big',
      layout: { rows: big, cols: wide },
    });
    sheet = applySheetWrite(
      sheet,
      { kind: 'cells', cells: [{ r: big[999]!, c: wide[599]!, i: { s: 'end' } }] },
      { now: 0, by: NOBODY },
    ).sheet;
    const made = spreadsheetWebPage(book(sheet), ['s1'], { font: 'Arial', pictures: new Map() });
    expect(made).toEqual({ ok: false, cells: 600_000 });
    expect(600_000).toBeGreaterThan(SHEET_WEB_PAGE_CELLS_MAX);
  });
});

describe('webPageFileNames', () => {
  it('makes names safe and numbers one taken twice, ignoring case', () => {
    expect(webPageFileNames(['Q1/Q2', 'costs', 'Costs', 'COSTS', ' ', 'a:b\u0001'])).toEqual([
      'Q1_Q2.html',
      'costs.html',
      'Costs (2).html',
      'COSTS (3).html',
      'Sheet.html',
      'a_b_.html',
    ]);
  });
});
