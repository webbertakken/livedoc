import { describe, expect, it } from 'vitest';
import type { SheetJson } from './sheet-json';
import { sheetSearchInputs } from './search-inputs';

// A Sheet tab's part of its content search text (docs/specs/013-workspace/content-search.md
// "tabSearchText"): the inputs of its sheets' cells that are not formulas, row-major.

function sheet(
  id: string,
  cells: SheetJson['cells'],
  rows = ['r1', 'r2'],
  cols = ['c1', 'c2'],
): SheetJson {
  return {
    id,
    tabId: 't',
    title: id,
    layout: { rows, cols },
    cells,
    rev: 1,
    createdAt: 1,
    updatedAt: 1,
    updatedBy: { id: '', name: '', color: '' },
  };
}

describe('sheetSearchInputs', () => {
  it('reads each sheet row by row, in layout order', () => {
    const s = sheet(
      's',
      [
        { r: 'r2', c: 'c1', i: { s: 'third' } },
        { r: 'r1', c: 'c2', i: { n: 42 } },
        { r: 'r1', c: 'c1', i: { s: 'first' } },
      ],
      ['r1', 'r2'],
    );
    expect(sheetSearchInputs([s])).toEqual(['first', '42', 'third']);
  });

  it('skips formulas, empty cells and cells outside the layout, and reads booleans as TRUE or FALSE', () => {
    const s = sheet('s', [
      { r: 'r1', c: 'c1', i: { f: { src: '=1+1' } } as never },
      { r: 'r1', c: 'c2', i: { b: true } },
      { r: 'r2', c: 'c1' },
      { r: 'r2', c: 'c2', i: { s: '' } },
      { r: 'gone', c: 'c1', i: { s: 'orphan' } },
    ]);
    expect(sheetSearchInputs([s])).toEqual(['TRUE']);
  });

  // A spreadsheet's sheet reaches 20 million grid cells (029-sheets/spreadsheet.md "Limits"): the work follows its
  // filled cells, never its grid.
  it('reads a sheet of 1,000 by 10,000 holding two cells without walking its grid', () => {
    const rows = Array.from({ length: 1_000 }, (_, i) => `r${i}`);
    // Counts each pass over the columns: walking the grid passes over them once a row.
    let passes = 0;
    const cols = new Proxy(
      Array.from({ length: 10_000 }, (_, i) => `c${i}`),
      {
        get(target, key, receiver) {
          if (key === Symbol.iterator || key === 'map' || key === 'forEach') passes++;
          return Reflect.get(target, key, receiver) as unknown;
        },
      },
    );
    const s = sheet(
      's',
      [
        { r: 'r999', c: 'c0', i: { s: 'last' } },
        { r: 'r0', c: 'c9999', i: { s: 'first' } },
      ],
      rows,
      cols,
    );
    expect(sheetSearchInputs([s])).toEqual(['first', 'last']);
    expect(passes).toBe(1);
  });

  it('takes the sheets in the order given', () => {
    const a = sheet('a', [{ r: 'r1', c: 'c1', i: { s: 'A' } }]);
    const b = sheet('b', [{ r: 'r1', c: 'c1', i: { s: 'B' } }]);
    expect(sheetSearchInputs([b, a])).toEqual(['B', 'A']);
  });
});
