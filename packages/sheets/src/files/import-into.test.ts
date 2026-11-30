// docs/specs/029-sheets/files-and-print.md "Import" (D591-D593): a file's sheets made ready to join a spreadsheet,
// and its first sheet's cells written into the active sheet three ways, each loss named.
import { describe, expect, it } from 'vitest';
import { book } from '../testing/book';
import { applySheetWrite, type SheetWrite } from '../store';
import { cellKey, type SheetLayout } from '../sheet';
import { inputAsText } from '../typed-input';
import { sheetsFromText } from './csv-file';
import { appendRowOf, cellsOnlyLoss, importedCells, sheetsToJoin } from './import-into';
import type { SheetFromFile, SheetsFromFile } from './workbook-file';

let n = 7;
const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
const text = (csv: string): SheetsFromFile =>
  sheetsFromText(
    new TextEncoder().encode(csv),
    { split: 'detect', convert: true },
    'File',
    'en-GB',
    rand,
  );

const layout = (tag: string, extra: Partial<SheetLayout> = {}): SheetLayout => ({
  rows: [`${tag}r0`, `${tag}r1`],
  cols: [`${tag}c0`, `${tag}c1`],
  ...extra,
});
const fileSheet = (
  id: string,
  title: string,
  extra: Partial<SheetFromFile> = {},
): SheetFromFile => ({
  id,
  title,
  layout: layout(id),
  cells: [],
  ...extra,
});
const target = {
  titles: ['Data', 'Totals'],
  layouts: [] as SheetLayout[],
  room: 198,
  comments: true,
};

describe('sheetsToJoin', () => {
  it('fits taken names with the next number and names each change (D591)', () => {
    const joined = sheetsToJoin(
      { sheets: [fileSheet('a', 'Data'), fileSheet('b', 'New')], losses: [] },
      target,
    );
    expect(joined.sheets.map((s) => s.title)).toEqual(['Data 2', 'New']);
    expect(joined.losses).toEqual([{ k: 'sheet_renamed', from: 'Data', to: 'Data 2' }]);
  });

  it('leaves out a named range whose name the spreadsheet has, case aside, and keeps the rest', () => {
    const range = { r1: 'ar0', c1: 'ac0', r2: 'ar0', c2: 'ac0' };
    const joined = sheetsToJoin(
      {
        sheets: [
          fileSheet('a', 'A', {
            layout: layout('a', {
              names: [
                { name: 'rate', ...range },
                { name: 'Mine', ...range },
              ],
            }),
          }),
        ],
        losses: [],
      },
      {
        ...target,
        layouts: [
          layout('x', { names: [{ name: 'Rate', r1: 'xr0', c1: 'xc0', r2: 'xr0', c2: 'xc0' }] }),
        ],
      },
    );
    expect(joined.sheets[0]!.layout.names).toEqual([{ name: 'Mine', ...range }]);
    expect(joined.losses).toEqual([{ k: 'name_taken', name: 'rate' }]);
  });

  it('cuts sheets past the room left, lists the workbook’s parts, and leaves comments where none are held', () => {
    const thread = { id: 't', r: 'ar0', c: 'ac0', comments: [] } as unknown as NonNullable<
      SheetFromFile['threads']
    >[number];
    const joined = sheetsToJoin(
      {
        sheets: [fileSheet('a', 'A', { threads: [thread, thread] }), fileSheet('b', 'B')],
        losses: [],
        functions: [{ name: 'TWICE' } as never],
        kept: {} as never,
      },
      { ...target, room: 1, comments: false },
    );
    expect(joined.sheets.map((s) => [s.title, s.threads])).toEqual([['A', undefined]]);
    expect(joined.losses).toEqual([
      { k: 'sheets_cut', kept: 1, had: 2 },
      { k: 'threads_left', sheet: 'A', count: 2 },
      { k: 'workbook_left', parts: ['named functions', 'kept content'] },
    ]);
  });
});

describe('cellsOnlyLoss', () => {
  it('names the other sheets and the first sheet’s parts beyond its cells, in order (D593)', () => {
    const merges = [{ r1: 'ar0', c1: 'ac0', r2: 'ar1', c2: 'ac0' }];
    expect(
      cellsOnlyLoss({
        sheets: [
          fileSheet('a', 'A', { layout: layout('a', { merges, colSize: { ac0: 40 } }) }),
          fileSheet('b', 'B'),
        ],
        losses: [],
      }),
    ).toEqual({ k: 'cells_only', sheets: 1, parts: ['merges', 'sizes'] });
    expect(cellsOnlyLoss(text('a,b\n'))).toBeNull();
    expect(cellsOnlyLoss({ sheets: [], losses: [] })).toBeNull();
  });
});

describe('importedCells', () => {
  const ctxApply = { now: 1, by: { id: '', name: '', color: '#000000' } };
  function landed(b: ReturnType<typeof book>, edits: { sheetId: string; write: SheetWrite }[]) {
    let sheet = b.sheets[0]!;
    for (const e of edits) sheet = applySheetWrite(sheet, e.write, ctxApply).sheet;
    b.wb.updateSheet(sheet);
    const at = (a: number, c: number) =>
      sheet.cells.get(cellKey(sheet.layout.rows[a]!, sheet.layout.cols[c]!));
    return {
      sheet,
      at,
      text: (a: number, c: number) => inputAsText(at(a, c)?.input, b.wb.ctxFor(sheet.id), 'en-GB'),
    };
  }

  it('appends under the last row holding a value, from column A, formulas shifted', () => {
    const b = book({ A1: 'x', C3: '5' });
    const id = b.sheets[0]!.id;
    expect(appendRowOf(b.sheets[0]!)).toBe(3);
    const done = importedCells(b.wb, id, 'appendRows', { r: 9, c: 9 }, text('1,=A1*2\n'), rand)!;
    const { text: t } = landed(b, done.edits);
    expect([t(3, 0), t(3, 1)]).toEqual(['1', '=A4*2']);
    expect(done.range).toEqual({ r1: 3, c1: 0, r2: 3, c2: 1 });
  });

  it('writes from the active cell, the grid grown past its edge', () => {
    const b = book({ A1: 'x' }, { rows: 3, cols: 3 });
    const done = importedCells(
      b.wb,
      b.sheets[0]!.id,
      'atSelectedCell',
      { r: 2, c: 2 },
      text('a,b\nc,d\n'),
      rand,
    )!;
    const { sheet, text: t } = landed(b, done.edits);
    expect(sheet.layout.rows.length).toBe(4);
    expect([t(2, 2), t(2, 3), t(3, 3), t(0, 0)]).toEqual(['a', 'b', 'd', 'x']);
  });

  it('empties the sheet and its merges first when replacing it, writing from A1', () => {
    const b = book({ A1: 'old', D9: 'gone' });
    const id = b.sheets[0]!.id;
    const l = b.sheets[0]!.layout;
    b.sheets[0] = {
      ...b.sheets[0]!,
      layout: {
        ...l,
        merges: [{ r1: l.rows[5]!, c1: l.cols[5]!, r2: l.rows[6]!, c2: l.cols[5]! }],
      },
    };
    b.wb.updateSheet(b.sheets[0]);
    const done = importedCells(b.wb, id, 'replaceSheet', { r: 4, c: 4 }, text('new\n'), rand)!;
    const { sheet, at, text: t } = landed(b, done.edits);
    expect([t(0, 0), at(8, 3)]).toEqual(['new', undefined]);
    expect(sheet.layout.merges ?? []).toEqual([]);
  });

  it('answers null without the sheet or a file sheet, and writes nothing for an empty one', () => {
    const b = book({ A1: 'x' });
    expect(importedCells(b.wb, 'nope', 'appendRows', { r: 0, c: 0 }, text('a\n'), rand)).toBeNull();
    expect(
      importedCells(
        b.wb,
        b.sheets[0]!.id,
        'appendRows',
        { r: 0, c: 0 },
        { sheets: [], losses: [] },
      ),
    ).toBeNull();
    const empty = importedCells(
      b.wb,
      b.sheets[0]!.id,
      'atSelectedCell',
      { r: 1, c: 1 },
      text(''),
      rand,
    )!;
    expect(empty.edits).toEqual([]);
  });
});
