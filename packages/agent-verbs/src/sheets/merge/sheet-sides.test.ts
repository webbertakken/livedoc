// docs/specs/027-repositories/native-files.md "A spreadsheet", both moved: "How a sheet is read".
import { describe, expect, it } from 'vitest';
import { sheetsOf } from '../../testing/merge-sheets';
import { readSides } from './sheet-sides';

describe('a sheet as a merge reads it', () => {
  it('runs to its last row and column holding a cell, each row its inputs across as typed', () => {
    const [sheet] = sheetsOf('s', {
      Sheet1: [['Tea', '=B1*2', ''], ['', '', { f: { b: true } }], [{ n: 'only a note' }]],
    });
    const [side] = readSides([sheet!]);
    expect(side).toMatchObject({ rows: 3, cols: 3 });
    expect(side!.readings).toEqual(['["Tea","=B1*2"]', '[]', '[]']);
    expect(side!.cellAt(1, 2)).toEqual({ text: '', format: { b: true }, formatKey: '{"b":true}' });
    expect(side!.cellAt(2, 0)).toEqual({ text: '', formatKey: '', note: 'only a note' });
    expect(side!.cellAt(99, 0)).toBeUndefined();
  });

  it('leaves out a cell at a row or column the sheet does not hold, and an empty one', () => {
    const [sheet] = sheetsOf('s', { Sheet1: [['Tea']] });
    const stray = {
      ...sheet!,
      cells: [...sheet!.cells, { r: 'gone', c: 's0c0', i: { s: 'x' } }, { r: 's0r4', c: 's0c4' }],
    };
    expect(readSides([stray])[0]).toMatchObject({ rows: 1, cols: 1 });
  });
});
