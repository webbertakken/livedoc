import { describe, expect, it } from 'vitest';
import { book } from './testing/book';
import { closeOpenDraft, previewFormula } from './formula-preview';

// docs/specs/029-sheets/grid-and-editing.md "Formulas", the result preview (D816).
describe('the formula result preview', () => {
  const b = book({ A1: '2', A2: '3', A3: 'x' });
  const id = b.sheets[0]!.id;
  const at = { r: 4, c: 0 };

  it('gives what a formula gives now, keeping no value', () => {
    expect(previewFormula(b.wb, id, at, '=A1*A2')).toBe(6);
    expect(previewFormula(b.wb, id, at, '=SUM(A1:A2)')).toBe(5);
    expect(b.v('A5')).toBeNull();
  });

  it('tries a draft with its open quote and brackets closed', () => {
    expect(previewFormula(b.wb, id, at, '=SUM(A1:A2')).toBe(5);
    expect(previewFormula(b.wb, id, at, '=MAX(A1,MIN(A2')).toBe(3);
    expect(previewFormula(b.wb, id, at, '=LEN("abc')).toBe(3);
  });

  it('gives an array its top-left value and an error as its value', () => {
    expect(previewFormula(b.wb, id, at, '=A1:A2')).toBe(2);
    expect(previewFormula(b.wb, id, at, '=A1/0')).toMatchObject({ e: '#DIV/0!' });
  });

  it('gives nothing for a draft that is no formula or still cannot be read', () => {
    expect(previewFormula(b.wb, id, at, 'plain')).toBeNull();
    expect(previewFormula(b.wb, id, at, '=')).toBeNull();
    expect(previewFormula(b.wb, id, at, '=1+')).toBeNull();
    expect(previewFormula(b.wb, id, at, '=1)')).toBeNull();
    expect(previewFormula(b.wb, 'nope', at, '=1')).toBeNull();
  });
});

describe('closeOpenDraft', () => {
  it('closes an open quote, then every open bracket, innermost first', () => {
    expect(closeOpenDraft('=SUM(A1')).toBe('=SUM(A1)');
    expect(closeOpenDraft('=IF(A1,"a')).toBe('=IF(A1,"a")');
    expect(closeOpenDraft('=A({1,2')).toBe('=A({1,2})');
    expect(closeOpenDraft('=LEN("(")')).toBe('=LEN("(")');
    expect(closeOpenDraft('=1')).toBe('=1');
  });
});
