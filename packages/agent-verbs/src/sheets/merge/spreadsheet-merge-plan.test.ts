// docs/specs/027-repositories/native-files.md "A spreadsheet", both moved: rows three ways, cells by column, a
// clash noted on the cell, every other change an item not applied, the writes one strict changeset a sheet.
import { describe, expect, it } from 'vitest';
import type { CellChange, SheetWrite } from '@livedoc/sheets';
import { rowIds, sheetsOf, type GridCell } from '../../testing/merge-sheets';
import { planSpreadsheetMerge, type SpreadsheetMergeInput } from './spreadsheet-merge-plan';

type Grids = Record<string, GridCell[][]>;

const plan = (
  base: Grids | null,
  live: Grids,
  file: Grids,
  more: Partial<SpreadsheetMergeInput> = {},
) =>
  planSpreadsheetMerge({
    base: base && sheetsOf('b', base),
    live: sheetsOf('l', live),
    file: sheetsOf('f', file),
    path: 'docs/Budget.fods',
    newRowId: rowIds(),
    ...more,
  });

const cellsOf = (writes: readonly SheetWrite[]): CellChange[] =>
  writes.flatMap((w) => (w.kind === 'cells' ? w.cells : []));
const layoutOf = (writes: readonly SheetWrite[]) =>
  writes.flatMap((w) => (w.kind === 'layout' ? w.changes : []));

const BASE = {
  Sheet1: [
    ['Item', 'Cost'],
    ['Tea', '3'],
    ['Milk', '2'],
  ],
};

describe('a spreadsheet merged from its file', () => {
  it('writes a cell only the file changed, as one strict changeset at the revision read', () => {
    const merged = plan(BASE, BASE, {
      Sheet1: [
        ['Item', 'Cost'],
        ['Tea', '4'],
        ['Milk', '2'],
      ],
    });
    expect(merged).toMatchObject({ conflicts: [], unapplied: [], baseless: false });
    expect(merged.sheets).toEqual([
      {
        sheetId: 'l0',
        rev: 7,
        writes: [{ kind: 'cells', cells: [{ r: 'l0r1', c: 'l0c1', i: { n: 4 } }] }],
      },
    ]);
  });

  it('writes nothing for a change LiveDoc made, or the same change made on both', () => {
    const tea4 = {
      Sheet1: [
        ['Item', 'Cost'],
        ['Tea', '4'],
        ['Milk', '2'],
      ],
    };
    expect(plan(BASE, tea4, BASE).sheets).toEqual([]);
    expect(plan(BASE, tea4, tea4).sheets).toEqual([]);
  });

  it('keeps LiveDoc’s cell both changed differently, the file’s noted on it and reported', () => {
    const file = {
      Sheet1: [
        ['Item', 'Cost'],
        ['Tea', '4'],
        ['Milk', ''],
      ],
    };
    const live = {
      Sheet1: [
        ['Item', 'Cost'],
        ['Tea', '5'],
        ['Milk', { t: '1', n: 'Fresh' }],
      ],
    };
    const merged = plan(BASE, live, file);
    expect(merged.conflicts).toEqual(['Sheet1!B2', 'Sheet1!B3']);
    expect(cellsOf(merged.sheets[0]!.writes)).toEqual([
      { r: 'l0r1', c: 'l0c1', n: 'Not applied from docs/Budget.fods: 4' },
      { r: 'l0r2', c: 'l0c1', n: 'Fresh\n\nNot applied from docs/Budget.fods: removed' },
    ]);
    // A note already holding the words is not written again.
    const again = sheetsOf('l', {
      Sheet1: [
        ['Item', 'Cost'],
        ['Tea', { t: '5', n: 'Not applied from docs/Budget.fods: 4' }],
      ],
    });
    const settled = planSpreadsheetMerge({
      base: sheetsOf('b', {
        Sheet1: [
          ['Item', 'Cost'],
          ['Tea', '3'],
        ],
      }),
      live: again,
      file: sheetsOf('f', {
        Sheet1: [
          ['Item', 'Cost'],
          ['Tea', '4'],
        ],
      }),
      path: 'docs/Budget.fods',
      newRowId: rowIds(),
    });
    expect(settled.conflicts).toEqual(['Sheet1!B2']);
    expect(cellsOf(settled.sheets[0]?.writes ?? []).filter((c) => c.r === 'l0r1')).toEqual([]);
  });

  it('merges a format whole: the file’s taken, a clash noted as formatting', () => {
    const bold = { b: true } as const;
    const file: Grids = {
      Sheet1: [
        [{ t: 'Item', f: bold }, 'Cost'],
        ['Tea', { t: '3', f: { i: true } }],
        ['Milk', '2'],
      ],
    };
    const live: Grids = {
      Sheet1: [
        ['Item', 'Cost'],
        ['Tea', { t: '3', f: { u: true } }],
        ['Milk', '2'],
      ],
    };
    const merged = plan(BASE, live, file);
    expect(cellsOf(merged.sheets[0]!.writes)).toEqual([
      { r: 'l0r0', c: 'l0c0', f: { b: true } },
      { r: 'l0r1', c: 'l0c1', n: 'Not applied from docs/Budget.fods: formatting' },
    ]);
    // A format the file took off goes, and LiveDoc's keys the file lacks are taken off.
    const plain = plan(
      { Sheet1: [[{ t: 'Item', f: bold }]] },
      { Sheet1: [[{ t: 'Item', f: bold }]] },
      { Sheet1: [['Item']] },
    );
    expect(cellsOf(plain.sheets[0]!.writes)).toEqual([{ r: 'l0r0', c: 'l0c0', f: null }]);
    const swapped = plan(
      { Sheet1: [[{ t: 'Item', f: bold }]] },
      { Sheet1: [[{ t: 'Item', f: bold }]] },
      { Sheet1: [[{ t: 'Item', f: { i: true } }]] },
    );
    expect(cellsOf(swapped.sheets[0]!.writes)).toEqual([
      { r: 'l0r0', c: 'l0c0', f: { i: true, b: null } },
    ]);
    const added = plan(
      { Sheet1: [[{ t: 'Item', f: bold }]] },
      { Sheet1: [[{ t: 'Item', f: bold }]] },
      { Sheet1: [[{ t: 'Item', f: { b: true, i: true } }]] },
    );
    expect(cellsOf(added.sheets[0]!.writes)).toEqual([
      { r: 'l0r0', c: 'l0c0', f: { b: true, i: true } },
    ]);
  });

  it('notes a cell once however many of its parts clash, beside what it writes', () => {
    const base: Grids = { Sheet1: [['Tea', '3']] };
    const live: Grids = {
      Sheet1: [
        [
          { t: 'Coffee', f: { b: true } },
          { t: '3', f: { b: true } },
        ],
      ],
    };
    const file: Grids = {
      Sheet1: [
        [
          { t: 'Cocoa', f: { i: true } },
          { t: '4', f: { i: true } },
        ],
      ],
    };
    const merged = plan(base, live, file);
    expect(merged.conflicts).toEqual(['Sheet1!A1', 'Sheet1!B1']);
    expect(cellsOf(merged.sheets[0]!.writes)).toEqual([
      { r: 'l0r0', c: 'l0c1', i: { n: 4 }, n: 'Not applied from docs/Budget.fods: formatting' },
      {
        r: 'l0r0',
        c: 'l0c0',
        n: 'Not applied from docs/Budget.fods: Cocoa\n\nNot applied from docs/Budget.fods: formatting',
      },
    ]);
  });

  it('empties a cell only the file emptied', () => {
    const merged = plan(BASE, BASE, {
      Sheet1: [
        ['Item', 'Cost'],
        ['Tea', ''],
        ['Milk', '2'],
      ],
    });
    expect(cellsOf(merged.sheets[0]!.writes)).toEqual([{ r: 'l0r1', c: 'l0c1', i: null }]);
  });

  it('adds the rows the file added and removes those it removed that LiveDoc left', () => {
    const file = {
      Sheet1: [
        ['Item', 'Cost'],
        ['Bread', '1'],
        ['Tea', '3'],
      ],
    };
    const live = {
      Sheet1: [
        ['Item', 'Cost'],
        ['Tea', '3'],
        ['Milk', '2'],
        ['Jam', '6'],
      ],
    };
    const merged = plan(BASE, live, file);
    expect(layoutOf(merged.sheets[0]!.writes)).toEqual([
      { k: 'deleteRows', ids: ['l0r2'] },
      { k: 'insertRows', after: 'l0r0', ids: ['new0'] },
    ]);
    expect(cellsOf(merged.sheets[0]!.writes)).toEqual([
      { r: 'new0', c: 'l0c0', i: { s: 'Bread' } },
      { r: 'new0', c: 'l0c1', i: { n: 1 } },
    ]);
  });

  it('replaces rows only the file changed place by place, and adds at the top', () => {
    const file = {
      Sheet1: [['Title'], ['Item', 'Cost'], ['Tea', '9'], ['Milk', '8'], ['Jam', '7']],
    };
    const merged = plan(BASE, BASE, file);
    expect(layoutOf(merged.sheets[0]!.writes)).toEqual([
      { k: 'insertRows', after: null, ids: ['new0'] },
      { k: 'insertRows', after: 'l0r2', ids: ['new1'] },
    ]);
    const shorter = plan(BASE, BASE, {
      Sheet1: [
        ['Item', 'Cost'],
        ['Coffee', '9'],
      ],
    });
    expect(layoutOf(shorter.sheets[0]!.writes)).toEqual([{ k: 'deleteRows', ids: ['l0r2'] }]);
  });

  it('keeps LiveDoc’s rows where both changed a stretch unalike, the file’s noted', () => {
    const live = {
      Sheet1: [
        ['Item', 'Cost'],
        ['Coffee', '3'],
      ],
    };
    const file = {
      Sheet1: [
        ['Item', 'Cost'],
        ['Tea', '3'],
        ['Cake', '1'],
        ['Milk', '9'],
      ],
    };
    const merged = plan(BASE, live, file);
    expect(merged.conflicts).toEqual(['Sheet1!A2']);
    expect(cellsOf(merged.sheets[0]!.writes)).toEqual([
      { r: 'l0r1', c: 'l0c0', n: 'Not applied from docs/Budget.fods: rows 2-4' },
    ]);
    // Rows the file removed where LiveDoc changed them stay, noted "removed".
    const removed = plan(
      BASE,
      {
        Sheet1: [
          ['Item', 'Cost'],
          ['Tea', '5'],
        ],
      },
      { Sheet1: [['Item', 'Cost']] },
    );
    expect(cellsOf(removed.sheets[0]!.writes)).toEqual([
      { r: 'l0r1', c: 'l0c0', n: 'Not applied from docs/Budget.fods: removed' },
    ]);
  });

  it('carries a formula the file wrote to the cells it reads in LiveDoc', () => {
    const base = {
      Sheet1: [
        ['Tea', '3'],
        ['Milk', '2'],
      ],
      Totals: [['=Sheet1!B1']],
    };
    const live = {
      Sheet1: [
        ['New', '0'],
        ['Tea', '3'],
        ['Milk', '2'],
      ],
      Totals: [['=Sheet1!B2']],
    };
    const file = {
      Sheet1: [
        ['Tea', '3'],
        ['Milk', '2'],
        ['=SUM(B1:B2)+B10', ''],
      ],
      Totals: [['=Sheet1!B2*2']],
    };
    const merged = plan(base, live, file);
    const formulas = merged.sheets.flatMap((s) => cellsOf(s.writes)).map((c) => c.i);
    expect(formulas).toEqual([
      {
        f: {
          t: 'SUM(@0)+@1',
          r: [
            { r1: 'l0r1', c1: 'l0c1', r2: 'l0r2', c2: 'l0c1' },
            { r1: 'l0r9', c1: 'l0c1' },
          ],
        },
      },
      undefined,
    ]);
    expect(merged.conflicts).toEqual(['Totals!A1']);
  });

  it('writes no formula it cannot carry: an item with its cell', () => {
    const base = { Sheet1: [['Tea'], ['Milk']] };
    const live = { Sheet1: [['Coffee'], ['Milk']] };
    const file = { Sheet1: [['Cocoa'], ['Milk'], ['=A1&Other!A1']], Other: [['x']] };
    const merged = plan(base, live, file);
    expect(merged.unapplied).toEqual([
      { kind: 'a sheet', at: 'Other' },
      { kind: 'a formula', at: 'Sheet1!A3' },
    ]);
    // A formula that reads a row the file changed where LiveDoc changed it too cannot follow it.
    expect(
      plan(base, live, { Sheet1: [['Cocoa'], ['Cake'], ['Milk'], ['=A1']] }).unapplied,
    ).toEqual([{ kind: 'a formula', at: 'Sheet1!A3' }]);
    // Nor one reading past the file's rows when its last row is LiveDoc's kept.
    const past = plan(
      { Sheet1: [['A'], ['B']], Totals: [['1']] },
      { Sheet1: [['A'], ['X']], Totals: [['1']] },
      { Sheet1: [['A'], ['Y'], ['Z']], Totals: [['=Sheet1!A9']] },
    );
    expect(past.unapplied).toEqual([{ kind: 'a formula', at: 'Totals!A1' }]);
  });

  it('lists the other kinds of change, by sheet, and merges no cells of a sheet whose columns changed', () => {
    const base = { Sheet1: [['Tea', '3']], Notes: [['a']], Gone: [['x']] };
    const live = { Sheet1: [['Tea', '3']], Notes: [['a']] };
    const file = {
      Notes: [['b', 'wide']],
      Sheet1: [['Tea', { t: '3', n: 'note' }]],
      Added: [['y']],
    };
    const merged = planSpreadsheetMerge({
      base: sheetsOf('b', base),
      live: sheetsOf('l', live),
      file: sheetsOf('f', file, { Sheet1: { frozenRows: 1 } }),
      path: 'p',
      newRowId: rowIds(),
    });
    expect(merged.unapplied).toEqual([
      { kind: 'a sheet', at: 'Gone' },
      { kind: 'a sheet', at: 'Added' },
      { kind: 'a sheet', at: 'Notes' },
      { kind: 'columns', at: 'Notes' },
      { kind: 'layout', at: 'Sheet1' },
      { kind: 'a note', at: 'Sheet1' },
    ]);
    expect(merged.sheets).toEqual([]);
  });

  it('lists a sheet LiveDoc removed that the file changed, and leaves one the file left', () => {
    const base = { Sheet1: [['Tea']], Old: [['x']] };
    const live = { Sheet1: [['Tea']] };
    expect(plan(base, live, { Sheet1: [['Tea']], Old: [['y']] }).unapplied).toEqual([
      { kind: 'a sheet', at: 'Old' },
    ]);
    expect(plan(base, live, base).unapplied).toEqual([]);
  });

  it('reads each object kind, rule and part by what it means, ids aside', () => {
    const at = (tag: string) => ({ r: `${tag}0r0`, c: `${tag}0c0`, dx: 0, dy: 0 });
    const objects = (tag: string, w: number) => ({
      Sheet1: {
        objects: [
          { id: `${tag}img`, kind: 'image', at: at(tag), width: w, height: 30, imageId: 'a' },
        ],
        rules: [
          {
            id: `${tag}rule`,
            range: { r1: `${tag}0r0`, c1: `${tag}0c0`, r2: `${tag}0r0`, c2: `${tag}0c0` },
          },
        ],
      },
    });
    const grids = { Sheet1: [['Tea']] };
    const same = planSpreadsheetMerge({
      base: sheetsOf('b', grids, objects('b', 30) as never),
      live: sheetsOf('l', grids),
      file: sheetsOf('f', grids, objects('f', 30) as never),
      path: 'p',
      newRowId: rowIds(),
    });
    expect(same.unapplied).toEqual([]);
    const moved = planSpreadsheetMerge({
      base: sheetsOf('b', grids, objects('b', 30) as never),
      live: sheetsOf('l', grids),
      file: sheetsOf('f', grids, objects('f', 60) as never),
      path: 'p',
      newRowId: rowIds(),
    });
    expect(moved.unapplied).toEqual([{ kind: 'a picture', at: 'Sheet1' }]);
    const threaded = planSpreadsheetMerge({
      base: sheetsOf('b', grids),
      live: sheetsOf('l', grids),
      file: sheetsOf('f', grids).map((s) => ({ ...s, threads: [{ anchor: 'f0r0' }] })),
      path: 'p',
      newRowId: rowIds(),
    });
    expect(threaded.unapplied).toEqual([{ kind: 'a comment', at: 'Sheet1' }]);
  });

  it('without a base keeps LiveDoc’s cells, notes every difference and lists rows past LiveDoc’s', () => {
    const merged = plan(
      null,
      { Sheet1: [['Tea', '3']] },
      {
        Sheet1: [
          ['Tea', '4'],
          ['Milk', '2'],
        ],
      },
    );
    expect(merged.baseless).toBe(true);
    expect(merged.conflicts).toEqual(['Sheet1!B1']);
    expect(merged.unapplied).toEqual([{ kind: 'rows', at: 'Sheet1' }]);
    expect(
      plan(null, { Sheet1: [['Tea']] }, { Sheet1: [['Tea']], Two: [['x']] }).unapplied,
    ).toEqual([{ kind: 'a sheet', at: 'Two' }]);
  });
});
