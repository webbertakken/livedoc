import { describe, expect, it } from 'vitest';
import type { SheetLayout, StoredFormula, StoredRef } from '../sheet';
import { columnsHeld } from './sheet-migration-held';

// docs/specs/029-sheets/migration.md "In place", D534: a Controls column stays while a cell lies in it or a formula
// of the workbook reads it.

const layout: SheetLayout = { rows: ['raaa', 'rbbb'], cols: ['caaa', 'cbbb', 'cccc', 'cddd'] };
const f = (...r: StoredRef[]): StoredFormula => ({ t: 'SUM(@0)', r });
const at = (sheetId: string, formula: StoredFormula) => ({ sheetId, formula });

const held = (
  formulas: ReturnType<typeof at>[],
  filled: string[] = [],
  ask: string[] = ['cccc'],
  titles: Record<string, string> = {},
) =>
  [
    ...columnsHeld({
      sheetId: 'sheetAAA1',
      title: titles.sheetAAA1 ?? 'Costs',
      layout,
      asked: ask,
      filled: new Set(filled),
      formulas,
    }),
  ].sort();

describe('columnsHeld', () => {
  it('holds a column a cell lies in', () => {
    expect(held([], ['cccc'])).toEqual(['cccc']);
  });

  it('holds nothing no cell lies in and no formula reads', () => {
    expect(held([at('sheetAAA1', f({ r1: 'raaa', c1: 'caaa', r2: 'rbbb', c2: 'cbbb' }))])).toEqual(
      [],
    );
  });

  it('holds a column inside a range of its own sheet, either way round', () => {
    expect(held([at('sheetAAA1', f({ r1: 'raaa', c1: 'cddd', r2: 'rbbb', c2: 'cbbb' }))])).toEqual([
      'cccc',
    ]);
  });

  it('holds a column a single cell reference names', () => {
    expect(held([at('sheetAAA1', f({ r1: 'raaa', c1: 'cccc' }))])).toEqual(['cccc']);
  });

  it('holds every column for a whole-row reference', () => {
    expect(held([at('sheetAAA1', f({ r1: 'raaa', r2: 'rbbb' }))])).toEqual(['cccc']);
  });

  it('holds the columns an open-ended range runs to', () => {
    expect(held([at('sheetAAA1', f({ r1: 'raaa', c1: 'cbbb', open: 'c' }))])).toEqual(['cccc']);
  });

  it("holds a column another sheet's formula reads by this sheet's id", () => {
    expect(held([at('sheetBBB2', f({ s: 'sheetAAA1', r1: 'raaa', c1: 'cccc' }))])).toEqual([
      'cccc',
    ]);
    expect(held([at('sheetBBB2', f({ r1: 'raaa', c1: 'cccc' }))])).toEqual([]);
  });

  it('holds every asked column for a reference it cannot place: by title, a table, a corner gone', () => {
    expect(held([at('sheetBBB2', f({ st: 'costs', p: [0, 0, 0, 0] }))])).toEqual(['cccc']);
    expect(held([at('sheetBBB2', f({ st: 'Other', p: [0, 0, 0, 0] }))])).toEqual([]);
    expect(held([at('sheetAAA1', f({ t: 'tbl1' }))])).toEqual(['cccc']);
    expect(held([at('sheetAAA1', f({ r1: 'raaa', c1: 'cgone', r2: 'raaa', c2: 'caaa' }))])).toEqual(
      ['cccc'],
    );
  });

  it('stops reading once every column asked about is held', () => {
    const later = at('sheetAAA1', f({ r1: 'raaa', c1: 'cccc' }));
    expect(held([at('sheetAAA1', f({ r1: 'raaa', c1: 'cccc' })), later], [], ['cccc'])).toEqual([
      'cccc',
    ]);
  });

  it('answers only the columns asked about', () => {
    expect(held([], ['caaa', 'cccc'], ['cddd'])).toEqual([]);
  });
});
