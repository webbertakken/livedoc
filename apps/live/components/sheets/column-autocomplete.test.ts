// settings.md "Suggestion controls" (Enable Autocomplete, D572): the column's one fitting text completes what is typed.
import { describe, expect, it } from 'vitest';
import type { Cell } from '@livedoc/sheets';
import { columnTexts, completionOf } from './column-autocomplete';

const ROWS = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5'];
const sheetOf = (
  column: Record<number, Cell['input']>,
  other: Record<number, Cell['input']> = {},
) => ({
  layout: { rows: ROWS, cols: ['a', 'b'] },
  cells: new Map<string, Cell>([
    ...Object.entries(column).map(([r, input]): [string, Cell] => [`r${r}:a`, { input }]),
    ...Object.entries(other).map(([r, input]): [string, Cell] => [`r${r}:b`, { input }]),
  ]),
});

describe('columnTexts', () => {
  it('reads the column’s texts but the edited cell’s, nearest first', () => {
    const sheet = sheetOf({
      0: { s: 'Far' },
      1: { s: 'Above' },
      2: { s: 'Own' },
      3: { s: 'Below' },
    });
    expect(columnTexts(sheet, 2, 0)).toEqual(['Above', 'Below', 'Far']);
  });

  it('leaves out numbers, true or false, formulas and other columns', () => {
    const sheet = sheetOf(
      { 0: { n: 12 }, 1: { b: true }, 3: { f: { t: 'A1', r: [] } }, 4: { s: 'Kept' } },
      { 1: { s: 'Other' } },
    );
    expect(columnTexts(sheet, 2, 0)).toEqual(['Kept']);
  });

  it('keeps each text once, case aside, as it is first met', () => {
    const sheet = sheetOf({ 1: { s: 'Apple' }, 3: { s: 'apple' }, 4: { s: 'Pear' } });
    expect(columnTexts(sheet, 2, 0)).toEqual(['Apple', 'Pear']);
  });

  it('reads at most the cells it is given, the nearest', () => {
    const sheet = sheetOf({ 0: { s: 'Far' }, 1: { s: 'Above' }, 3: { s: 'Below' } });
    expect(columnTexts(sheet, 2, 0, 2)).toEqual(['Above', 'Below']);
  });
});

describe('completionOf', () => {
  const texts = ['Apple', 'Apricot', 'Banana', 'Cherry pie', 'Cherry'];

  it('completes with the one text that starts with what is typed, case aside', () => {
    expect(completionOf(texts, 'ban')).toBe('Banana');
    expect(completionOf(texts, 'Apr')).toBe('Apricot');
  });

  it('offers nothing when two texts fit', () => {
    expect(completionOf(texts, 'Ap')).toBeNull();
    expect(completionOf(texts, 'Cher')).toBeNull();
  });

  it('offers nothing for a text typed in full, nothing typed, a formula or a line break', () => {
    expect(completionOf(texts, 'banana')).toBeNull();
    expect(completionOf(texts, '')).toBeNull();
    expect(completionOf(['=SUM'], '=S')).toBeNull();
    expect(completionOf(['Ban\nana'], 'Ban\n')).toBeNull();
  });
});
