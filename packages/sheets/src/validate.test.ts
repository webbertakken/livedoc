import { describe, expect, it } from 'vitest';
import { cellBytes, validInput, validateSheetCreate, validateWrite } from './validate';
import { makeSheets } from './testing/book';
import { cellKey, type Sheet } from './sheet';
import { CellMap } from './cells/cell-map';
import type { SheetWrite } from './store';
import { SheetLimits } from './sheet-limits';
import { WORKBOOK_COLS_MAX } from './workbook/workbook-limits';

const base = (): Sheet =>
  makeSheets({ 'Sheet 1': { A1: '=SUM(B1:B2)' } }, { rows: 5, cols: 3 })[0]!;
const R = (i: number) => `s0r${i}`;
const C = (i: number) => `s0c${i}`;
const v = (w: unknown, s = base()) => validateWrite(s, w as SheetWrite);

describe('validateWrite', () => {
  it('accepts well-formed writes', () => {
    expect(
      v({ kind: 'cells', cells: [{ r: R(0), c: C(0), i: { n: 1 }, f: { b: true, i: null } }] }),
    ).toEqual({ ok: true });
    expect(v({ kind: 'title', title: 'Budget' })).toEqual({ ok: true });
    expect(
      v({
        kind: 'cells',
        cells: [{ r: R(0), c: C(0), i: { f: { t: 'GOOGLEFINANCE("X")', r: [], c: { n: 9 } } } }],
      }),
    ).toEqual({ ok: true });
    expect(
      v({ kind: 'layout', changes: [{ k: 'insertRows', after: null, ids: ['abcd12'] }] }),
    ).toEqual({ ok: true });
    expect(v({ kind: 'layout', changes: [{ k: 'deleteRows', ids: [R(0)] }] })).toEqual({
      ok: true,
    });
    expect(v({ kind: 'layout', changes: [{ k: 'size', axis: 'c', ids: [C(0)], px: 50 }] })).toEqual(
      { ok: true },
    );
    expect(v({ kind: 'layout', changes: [{ k: 'filter', filter: null }] })).toEqual({ ok: true });
    expect(v({ kind: 'layout', changes: [{ k: 'merges', merges: [] }] })).toEqual({ ok: true });
    expect(
      v({
        kind: 'layout',
        changes: [
          { k: 'filterCond', col: C(0), cond: { values: ['a'], op: 'between', a: '1', b: '2' } },
        ],
      }),
    ).toEqual({ ok: true });
  });
  it.each([
    [{ kind: 'nope' }, 'write_invalid'],
    [null, 'write_invalid'],
    [{ kind: 'title', title: '  ' }, 'title_invalid'],
    [{ kind: 'title', title: 'x'.repeat(101) }, 'title_invalid'],
    [{ kind: 'cells', cells: 'x' }, 'write_invalid'],
    [{ kind: 'cells', cells: [{ r: 'BAD', c: C(0) }] }, 'axis_id_invalid'],
    [{ kind: 'cells', cells: [{ r: R(0), c: C(0), i: { n: Infinity } }] }, 'write_invalid'],
    [{ kind: 'cells', cells: [{ r: R(0), c: C(0), i: { n: 1, s: 'x' } }] }, 'write_invalid'],
    [
      { kind: 'cells', cells: [{ r: R(0), c: C(0), i: { s: 'x'.repeat(10_001) } }] },
      'input_too_long',
    ],
    [
      { kind: 'cells', cells: [{ r: R(0), c: C(0), i: { f: { t: '@1', r: [{}] } } }] },
      'formula_invalid',
    ],
    [
      { kind: 'cells', cells: [{ r: R(0), c: C(0), i: { f: { t: '1', r: [{}] } } }] },
      'formula_invalid',
    ],
    [
      { kind: 'cells', cells: [{ r: R(0), c: C(0), i: { f: { t: '(((', r: [] } } }] },
      'formula_invalid',
    ],
    [
      { kind: 'cells', cells: [{ r: R(0), c: C(0), i: { f: { t: 'x'.repeat(8001), r: [] } } }] },
      'input_too_long',
    ],
    // formulas.md "Left-out functions" (D578): a cached value is a scalar, kept only on a left-out function's formula.
    [
      {
        kind: 'cells',
        cells: [
          { r: R(0), c: C(0), i: { f: { t: 'GOOGLEFINANCE("X")', r: [], c: { n: 1, s: 'x' } } } },
        ],
      },
      'write_invalid',
    ],
    [
      {
        kind: 'cells',
        cells: [{ r: R(0), c: C(0), i: { f: { t: 'SUM(1)', r: [], c: { n: 1 } } } }],
      },
      'formula_invalid',
    ],
    [
      {
        kind: 'cells',
        cells: [
          { r: R(0), c: C(0), i: { f: { t: 'AI("x")', r: [], c: { s: 'x'.repeat(10_001) } } } },
        ],
      },
      'input_too_long',
    ],
    [
      { kind: 'cells', cells: [{ r: R(0), c: C(0), i: { f: { t: '@0', r: [{ r1: 'BAD' }] } } }] },
      'write_invalid',
    ],
    [
      { kind: 'cells', cells: [{ r: R(0), c: C(0), i: { f: { t: '@0', r: [{ zz: 1 }] } } }] },
      'write_invalid',
    ],
    [
      { kind: 'cells', cells: [{ r: R(0), c: C(0), i: { f: { t: '1', r: [], x: 1 } } }] },
      'write_invalid',
    ],
    [{ kind: 'cells', cells: [{ r: R(0), c: C(0), f: { b: 'yes' } }] }, 'format_invalid'],
    [
      { kind: 'cells', cells: Array.from({ length: 5001 }, () => ({ r: R(0), c: C(0) })) },
      'write_too_large',
    ],
    [
      {
        kind: 'cells',
        cells: [
          { r: R(0), c: C(0), i: { s: 'x'.repeat(9000) } },
          ...Array.from({ length: 200 }, () => ({ r: R(0), c: C(0), i: { s: 'y'.repeat(9000) } })),
        ],
      },
      'write_too_large',
    ],
    [{ kind: 'layout', changes: [] }, 'write_invalid'],
    [
      { kind: 'layout', changes: [{ k: 'insertRows', after: null, ids: [R(0)] }] },
      'axis_id_invalid',
    ],
    [
      { kind: 'layout', changes: [{ k: 'insertRows', after: null, ids: ['abcd12', 'abcd12'] }] },
      'axis_id_invalid',
    ],
    [
      { kind: 'layout', changes: [{ k: 'insertRows', after: 'BAD', ids: ['abcd12'] }] },
      'axis_id_invalid',
    ],
    [{ kind: 'layout', changes: [{ k: 'insertCols', after: null, ids: [] }] }, 'axis_id_invalid'],
    [{ kind: 'layout', changes: [{ k: 'deleteRows', ids: ['BAD'] }] }, 'axis_id_invalid'],
    [
      { kind: 'layout', changes: [{ k: 'moveRows', ids: [R(0)], after: 'BAD' }] },
      'axis_id_invalid',
    ],
    [{ kind: 'layout', changes: [{ k: 'size', axis: 'r', ids: [R(0)], px: 5 }] }, 'write_invalid'],
    [
      { kind: 'layout', changes: [{ k: 'size', axis: 'r', ids: ['BAD'], px: 50 }] },
      'axis_id_invalid',
    ],
    [
      { kind: 'layout', changes: [{ k: 'hide', axis: 'r', ids: [R(0)], hidden: 'y' }] },
      'write_invalid',
    ],
    [{ kind: 'layout', changes: [{ k: 'freeze', rows: 99 }] }, 'write_invalid'],
    [{ kind: 'layout', changes: [{ k: 'freeze', cols: -1 }] }, 'write_invalid'],
    [{ kind: 'layout', changes: [{ k: 'merge', range: { r1: 'BAD' } }] }, 'merge_invalid'],
    [{ kind: 'layout', changes: [{ k: 'merges', merges: 'x' }] }, 'merge_invalid'],
    [{ kind: 'layout', changes: [{ k: 'filter', filter: { r1: R(0) } }] }, 'filter_invalid'],
    [{ kind: 'layout', changes: [{ k: 'filterCond', col: 'BAD', cond: null }] }, 'filter_invalid'],
    [
      { kind: 'layout', changes: [{ k: 'filterCond', col: C(0), cond: { values: 5 } }] },
      'filter_invalid',
    ],
    [
      { kind: 'layout', changes: [{ k: 'filterCond', col: C(0), cond: { op: 'contains', a: 5 } }] },
      'filter_invalid',
    ],
    [
      { kind: 'layout', changes: [{ k: 'filterCond', col: C(0), cond: { op: 'nope' } }] },
      'filter_invalid',
    ],
    [
      {
        kind: 'layout',
        changes: [
          {
            k: 'filter',
            filter: { r1: R(0), c1: C(0), r2: R(4), c2: C(2), conds: { [C(0)]: { x: 1 } } },
          },
        ],
      },
      'filter_invalid',
    ],
    [
      { kind: 'layout', changes: [{ k: 'deleteRows', ids: [0, 1, 2, 3, 4].map(R) }] },
      'write_invalid',
    ],
    [{ kind: 'layout', changes: [{ k: 'what' }] }, 'write_invalid'],
    [
      { kind: 'layout', changes: Array.from({ length: 101 }, () => ({ k: 'freeze', rows: 0 })) },
      'write_invalid',
    ],
    [
      {
        kind: 'layout',
        changes: [
          {
            k: 'insertCols',
            after: null,
            ids: Array.from({ length: 198 }, (_, i) => `zz${String(i).padStart(4, '0')}`),
          },
        ],
      },
      'sheet_too_large',
    ],
  ])('%j is %s', (w, error) => {
    expect(v(w)).toMatchObject({ ok: false, error });
  });
  it('refuses overlapping merges and too many merges', () => {
    const s = base();
    const m = (r1: number, c1: number, r2: number, c2: number) => ({
      k: 'merge',
      range: { r1: R(r1), c1: C(c1), r2: R(r2), c2: C(c2) },
    });
    expect(v({ kind: 'layout', changes: [m(0, 0, 1, 1), m(1, 1, 2, 2)] }, s)).toMatchObject({
      error: 'merge_invalid',
    });
    expect(v({ kind: 'layout', changes: [m(0, 0, 1, 1), m(2, 0, 3, 1)] }, s)).toEqual({ ok: true });
  });
  it('refuses a full sheet, but lets an oversized sheet shrink', () => {
    const s = base();
    const cells = s.cells.copy();
    for (let i = 0; i < 50_000; i++) cells.set(cellKey(`x${i}`, 'y'), { input: { n: i } });
    const full = { ...s, cells };
    expect(v({ kind: 'cells', cells: [{ r: R(1), c: C(1), i: { n: 1 } }] }, full)).toMatchObject({
      error: 'sheet_full',
    });
    expect(v({ kind: 'layout', changes: [{ k: 'deleteRows', ids: [R(1)] }] }, full)).toEqual({
      ok: true,
    });
    const fat = s.cells.copy();
    for (let i = 0; i < 500; i++)
      fat.set(cellKey(R(0), `c${i}`), { input: { s: 'x'.repeat(9000) } });
    expect(
      v({ kind: 'cells', cells: [{ r: R(1), c: C(1), i: { n: 1 } }] }, { ...s, cells: fat }),
    ).toMatchObject({ error: 'sheet_full' });
    const sized = {
      ...s,
      layout: {
        ...s.layout,
        rowSize: Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [`q${i}`, 30])),
      },
    };
    expect(v({ kind: 'cells', cells: [{ r: R(1), c: C(1), i: { n: 1 } }] }, sized)).toMatchObject({
      error: 'sheet_full',
    });
  });
});

describe('the look options', () => {
  it('takes flags and sizes in range, and refuses anything else', () => {
    const opt = (o: Record<string, unknown>) =>
      v({ kind: 'layout', changes: [{ k: 'options', ...o }] });
    expect(opt({ showGrid: false, showHeaders: true, colWidth: 150, rowHeight: null })).toEqual({
      ok: true,
    });
    expect(opt({ tabColour: '#1a73e8', hidden: true })).toEqual({ ok: true });
    expect(opt({ tabColour: null, hidden: false })).toEqual({ ok: true });
    for (const bad of [
      { showGrid: 'no' },
      { colWidth: 10 },
      { rowHeight: 2.5 },
      { colWidth: 5000 },
      { tabColour: 'red' },
      { tabColour: '#ABCDEF' },
      { hidden: 'yes' },
    ])
      expect(opt(bad)).toMatchObject({ error: 'write_invalid' });
  });
  it('holds a seeded layout to the same', () => {
    const s = base();
    expect(
      validateSheetCreate({ ...s, layout: { ...s.layout, showGrid: false, colWidth: 140 } }),
    ).toEqual({ ok: true });
    expect(
      validateSheetCreate({ ...s, layout: { ...s.layout, showGrid: true as never } }),
    ).toMatchObject({ error: 'write_invalid' });
    expect(validateSheetCreate({ ...s, layout: { ...s.layout, setupPending: true } })).toEqual({
      ok: true,
    });
    expect(
      validateSheetCreate({ ...s, layout: { ...s.layout, setupPending: false as never } }),
    ).toMatchObject({ error: 'write_invalid' });
    expect(
      validateSheetCreate({ ...s, layout: { ...s.layout, tabColour: '#00ff00', hidden: true } }),
    ).toEqual({ ok: true });
    for (const bad of [{ tabColour: 'green' }, { hidden: false }])
      expect(
        validateSheetCreate({ ...s, layout: { ...s.layout, ...(bad as object) } }),
      ).toMatchObject({ error: 'write_invalid' });
    expect(validateSheetCreate({ ...s, layout: { ...s.layout, rowHeight: 3 } })).toMatchObject({
      error: 'write_invalid',
    });
  });
});

describe('card tables', () => {
  const table = (over: Record<string, unknown> = {}) => ({
    id: 'tbl1',
    head: R(0),
    cols: [{ c: C(0), field: 'Title' }],
    rows: { [R(1)]: 'item-1' },
    type: 'task',
    ...over,
  });
  const seed = (t: unknown) => {
    const s = base();
    return validateSheetCreate({ ...s, layout: { ...s.layout, cardTables: [t] as never } });
  };
  it('refuses a write that would set or remove one: no write touches a card table', () => {
    for (const t of [table(), null])
      expect(
        v({ kind: 'layout', changes: [{ k: 'cardTable', id: 'tbl1', table: t } as never] }),
      ).toMatchObject({
        error: 'write_invalid',
      });
  });
  it('takes a stored one a copy or a restore carries, and refuses a malformed one', () => {
    expect(seed(table())).toEqual({ ok: true });
    expect(seed(table({ drafts: [R(2)], controls: C(2) }))).toEqual({ ok: true });
    for (const bad of [
      table({ controls: 'BAD' }),
      table({ drafts: ['BAD'] }),
      table({ head: 'NO' }),
      table({ cols: [] }),
      table({ cols: [{ c: C(0), field: '' }] }),
      table({ rows: { [R(1)]: '' } }),
      table({ rows: [] }),
      table({ type: '' }),
      table({ extra: 1 }),
      'x',
    ])
      expect(seed(bad)).toMatchObject({ error: 'write_invalid' });
  });
  it('holds a seeded sheet to at most eight', () => {
    const s = base();
    const many = Array.from({ length: 9 }, (_, i) => table({ id: `tbl${i}x` }));
    expect(
      validateSheetCreate({ ...s, layout: { ...s.layout, cardTables: many.slice(0, 8) } }),
    ).toEqual({ ok: true });
    expect(validateSheetCreate({ ...s, layout: { ...s.layout, cardTables: many } })).toMatchObject({
      error: 'write_invalid',
    });
  });
});

describe('validateSheetCreate', () => {
  it('checks the whole sheet', () => {
    const s = base();
    expect(validateSheetCreate(s)).toEqual({ ok: true });
    expect(validateSheetCreate({ ...s, id: 'x' })).toMatchObject({ error: 'write_invalid' });
    expect(validateSheetCreate({ ...s, title: '' })).toMatchObject({ error: 'title_invalid' });
    expect(validateSheetCreate({ ...s, layout: { rows: ['BAD'], cols: ['abcd'] } })).toMatchObject({
      error: 'axis_id_invalid',
    });
    expect(
      validateSheetCreate({ ...s, layout: { rows: ['abcd', 'abcd'], cols: ['abcd'] } }),
    ).toMatchObject({ error: 'axis_id_invalid' });
    expect(validateSheetCreate({ ...s, layout: { rows: [], cols: [] } })).toMatchObject({
      error: 'write_invalid',
    });
    const bad = s.cells.copy();
    bad.set('r:c', { input: { x: 1 } as never });
    expect(validateSheetCreate({ ...s, cells: bad })).toMatchObject({ error: 'write_invalid' });
    const long = CellMap.from([['r:c', { input: { s: 'x'.repeat(10_001) } }]]);
    expect(validateSheetCreate({ ...s, cells: long })).toMatchObject({ error: 'input_too_long' });
    const fmt = CellMap.from([['r:c', { format: { b: false } as never }]]);
    expect(validateSheetCreate({ ...s, cells: fmt })).toMatchObject({ error: 'format_invalid' });
  });
  it('counts bytes and reads inputs', () => {
    expect(cellBytes({ input: { n: 1 }, format: { b: true } })).toBe(17);
    expect(cellBytes({})).toBe(0);
    expect(validInput(null)).toBe(false);
    expect(validInput([])).toBe(false);
    expect(validInput({ b: true })).toBe(true);
    expect(validInput({ q: 1 })).toBe(false);
    expect(validInput({ f: null })).toBe(false);
  });

  // inserted-objects.md "Images in a cell" (D630): a gallery id and alt text of up to 1,000 characters.
  it.each([
    [{ img: { id: 'img-1' } }, true],
    [{ img: { id: 'img-1', alt: 'A cow' } }, true],
    [{ img: { id: 'img-1', alt: 'a'.repeat(1000) } }, true],
    [{ img: { id: 'img-1', alt: 'a'.repeat(1001) } }, false],
    [{ img: { id: '' } }, false],
    [{ img: { id: 'x'.repeat(129) } }, false],
    [{ img: { id: 'data:image/png;base64,AA' } }, false],
    [{ img: { id: 'img-1', alt: 3 } }, false],
    [{ img: { id: 'img-1', w: 3 } }, false],
    [{ img: 'img-1' }, false],
    [{ img: { id: 'img-1' }, s: 'x' }, false],
  ])('checks a picture input %j', (input, ok) => {
    expect(validInput(input)).toBe(ok);
  });
});

// docs/specs/029-sheets/spreadsheet.md "Limits": a spreadsheet's sheets take the workbook's limits.
describe("a spreadsheet's sheet", () => {
  const spreadsheet = { limits: SheetLimits.spreadsheet };
  const ids = (n: number, prefix: string) =>
    Array.from({ length: n }, (_, i) => `${prefix}${String(i).padStart(5, '0')}`);

  it('takes an input up to 50,000 characters, and refuses one past', () => {
    const at = (n: number): SheetWrite => ({
      kind: 'cells',
      cells: [{ r: R(0), c: C(0), i: { s: 'x'.repeat(n) } }],
    });
    expect(validateWrite(base(), at(50_000), spreadsheet)).toEqual({ ok: true });
    expect(validateWrite(base(), at(50_001), spreadsheet)).toMatchObject({
      error: 'input_too_long',
    });
    // A Plan Sheet keeps its 10,000.
    expect(validateWrite(base(), at(10_001))).toMatchObject({ error: 'input_too_long' });
  });

  it('grows past a Plan Sheet’s 10,000 rows and 200 columns', () => {
    const rows: SheetWrite = {
      kind: 'layout',
      changes: [{ k: 'insertRows', after: null, ids: ids(10_000, 'rr') }],
    };
    expect(validateWrite(base(), rows)).toMatchObject({ error: 'sheet_too_large' });
    expect(validateWrite(base(), rows, spreadsheet)).toEqual({ ok: true });
    const cols: SheetWrite = {
      kind: 'layout',
      changes: [{ k: 'insertCols', after: null, ids: ids(300, 'cc') }],
    };
    expect(validateWrite(base(), cols, spreadsheet)).toEqual({ ok: true });
  });

  it('refuses a sheet wider than column ZZZ', () => {
    const cols: SheetWrite = {
      kind: 'layout',
      changes: [{ k: 'insertCols', after: null, ids: ids(WORKBOOK_COLS_MAX, 'cc') }],
    };
    expect(validateWrite(base(), cols, spreadsheet)).toMatchObject({ error: 'sheet_too_large' });
  });

  it('holds more than a Plan Sheet’s 50,000 cells', () => {
    const s = base();
    const cells = s.cells.copy();
    for (let i = 0; i < 50_000; i++) cells.set(cellKey(`x${i}`, 'y'), { input: { n: i } });
    const write: SheetWrite = { kind: 'cells', cells: [{ r: R(1), c: C(1), i: { n: 1 } }] };
    expect(validateWrite({ ...s, cells }, write, spreadsheet)).toEqual({ ok: true });
  });

  it('makes a sheet whole by the same limits', () => {
    const long = CellMap.from([['r:c', { input: { s: 'x'.repeat(20_000) } }]]);
    expect(validateSheetCreate({ ...base(), cells: long })).toMatchObject({
      error: 'input_too_long',
    });
    expect(validateSheetCreate({ ...base(), cells: long }, SheetLimits.spreadsheet)).toEqual({
      ok: true,
    });
  });
});

// pivot-tables.md "Working with one" (D612): a value or formula typed into a pivot table is refused; at its anchor by
// the layout alone, across its output where the caller works the output out.
describe('validateWrite and pivot tables', () => {
  const withPivot = (): Sheet => {
    const s = base();
    return {
      ...s,
      layout: {
        ...s.layout,
        objects: [
          {
            id: 'chart01',
            kind: 'chart',
            at: { r: R(2), c: C(1), dx: 0, dy: 0 },
            width: 300,
            height: 200,
            type: 'column',
          },
          { id: 'pivot01', kind: 'pivot', at: { r: R(2), c: C(1) } },
        ],
      },
    };
  };
  const typed = (r: number, c: number, i: unknown = { n: 1 }) => ({
    kind: 'cells',
    cells: [{ r: R(r), c: C(c), i }],
  });
  const refused = { ok: false, error: 'pivot_cell', at: `${R(2)}:${C(1)}` };

  it('refuses an input at an anchor, and lets a clear or an unchecked write through', () => {
    expect(v(typed(2, 1), withPivot())).toEqual(refused);
    expect(v(typed(2, 1, { s: 'x' }), withPivot())).toMatchObject({ error: 'pivot_cell' });
    expect(v(typed(2, 1, null), withPivot())).toEqual({ ok: true });
    expect(v(typed(2, 2), withPivot())).toEqual({ ok: true });
    expect(
      v({ kind: 'layout', changes: [{ k: 'size', axis: 'c', ids: [C(0)], px: 50 }] }, withPivot()),
    ).toEqual({ ok: true });
    expect(v(typed(2, 1))).toEqual({ ok: true });
    expect(validateWrite(withPivot(), typed(2, 1) as SheetWrite, { checkRules: false })).toEqual({
      ok: true,
    });
  });

  it('refuses an input where the caller says the output lies', () => {
    const pivotCellAt = (r: number, c: number) => r >= 2 && r <= 3 && c >= 1 && c <= 2;
    const check = (w: unknown) => validateWrite(withPivot(), w as SheetWrite, { pivotCellAt });
    expect(check(typed(3, 2))).toEqual({ ok: false, error: 'pivot_cell', at: `${R(3)}:${C(2)}` });
    expect(check(typed(4, 2))).toEqual({ ok: true });
    expect(check(typed(3, 2, null))).toEqual({ ok: true });
  });

  it('refuses a pivot table placed over its own anchor’s input in one write', () => {
    const w = {
      kind: 'layout',
      changes: [
        {
          k: 'object',
          id: 'pivot02',
          object: { id: 'pivot02', kind: 'pivot', at: { r: R(0), c: C(2) } },
        },
      ],
      cells: [{ r: R(0), c: C(2), i: { n: 2 } }],
    };
    expect(v(w)).toEqual({ ok: false, error: 'pivot_cell', at: `${R(0)}:${C(2)}` });
  });
});
