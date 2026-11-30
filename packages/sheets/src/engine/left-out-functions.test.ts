// docs/specs/029-sheets/formulas.md "Left-out functions" (D578): a formula calling a left-out function shows its
// cached value, read by the cells that read it; without one it is #NAME? naming the function.
import { describe, expect, it } from 'vitest';
import { cellKey, type StoredFormula } from '../sheet';
import { book } from '../testing/book';
import { workbookFileOf } from '../files/workbook-file';
import { shiftForCopy } from '../formula/stored';
import { sheetCopyOf } from '../workbook/sheet-copy';

const A1 = cellKey('s0r0', 's0c0');

function withCache(formula: string, c: StoredFormula['c']) {
  const b = book({ A1: formula, B1: '=A1*2', C1: '=ISERROR(A1)' });
  const input = b.sheets[0]!.cells.get(A1)!.input as { f: StoredFormula };
  b.put('A1', { f: { ...input.f, c } });
  return b;
}

describe('a left-out function in the engine', () => {
  it('is #NAME? naming the function when its formula has no cached value', () => {
    const b = book({
      A1: '=GOOGLEFINANCE("GOOG")',
      B1: '=GOOGLETRANSLATE("hi", "en", "fr") & "!"',
    });
    expect(b.v('A1')).toEqual({ e: '#NAME?', why: 'GOOGLEFINANCE isn’t available in LiveDoc.' });
    expect(b.v('B1')).toMatchObject({
      e: '#NAME?',
      why: 'GOOGLETRANSLATE isn’t available in LiveDoc.',
    });
  });

  it('shows the cached value, and the cells reading it read that value', () => {
    const b = withCache('=GOOGLEFINANCE("GOOG")', { n: 100 });
    expect(b.v('A1')).toBe(100);
    expect(b.v('B1')).toBe(200);
    expect(b.v('C1')).toBe(false);
  });

  it('shows a cached text, logical or error as it is', () => {
    expect(withCache('=GOOGLETRANSLATE("hi")', { s: 'salut' }).v('A1')).toBe('salut');
    expect(withCache('=DETECTLANGUAGE("hi")', { b: true }).v('A1')).toBe(true);
    expect(withCache('=AI("sum it")', { e: '#N/A' }).v('A1')).toEqual({ e: '#N/A' });
  });

  it('leaves a named function of the same name to be called', () => {
    const b = book({ A1: '=AI(2)' }, { functions: [{ name: 'AI', params: ['x'], body: '=x*3' }] });
    expect(b.v('A1')).toBe(6);
  });

  it('is #NAME? once the cell is typed again', () => {
    const b = withCache('=GOOGLEFINANCE("GOOG")', { n: 100 });
    b.set('A1', '=GOOGLEFINANCE("GOOG")');
    expect(b.v('A1')).toMatchObject({ e: '#NAME?' });
    expect(b.v('B1')).toMatchObject({ e: '#NAME?' });
  });
});

describe('a left-out function written to a file', () => {
  it('writes its formula with its cached value', () => {
    const b = withCache('=GOOGLEFINANCE("GOOG")', { n: 100 });
    const cells = workbookFileOf(b.wb, b.sheets, 'en-GB').sheets[0]!.cells;
    expect(cells.find((c) => c.r === 0 && c.c === 0)).toMatchObject({
      formula: '=GOOGLEFINANCE("GOOG")',
      value: { k: 'n', v: 100 },
    });
    expect(cells.find((c) => c.r === 0 && c.c === 1)).toMatchObject({ value: { k: 'n', v: 200 } });
  });
});

describe('a left-out function’s cached value moved', () => {
  const formula = (t: string, r: StoredFormula['r'] = []): StoredFormula => ({ t, r, c: { n: 1 } });
  const ctx = book({ A1: '1' }).wb.ctxFor('sheet0xx');

  it('stays while the formula reads what it read, and goes once a copy reads elsewhere', () => {
    const fixed = formula('GOOGLEFINANCE("GOOG")');
    expect(shiftForCopy(fixed, 3, 1, ctx)).toBe(fixed);
    const relative = formula('GOOGLEFINANCE(@0)', [{ r1: 's0r0', c1: 's0c0' }]);
    expect(shiftForCopy(relative, 1, 0, ctx).c).toBeUndefined();
  });

  it('goes with a copy of its sheet', () => {
    const b = withCache('=GOOGLEFINANCE("GOOG")', { n: 100 });
    const copy = sheetCopyOf(b.sheets[0]!, b.wb.ctxFor(b.sheets[0]!.id), {
      id: 'copy01',
      title: 'Copy',
    });
    expect(copy.cells.find((c) => c.i && 'f' in c.i)?.i).toMatchObject({ f: { c: { n: 100 } } });
  });
});
