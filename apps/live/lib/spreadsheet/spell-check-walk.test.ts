// settings.md "Spelling": the walk's order (across each row, then down; the active sheet from the active cell, the
// sheets after it, wrapping round), hidden lines left out, and the next misspelt word along it.
import { describe, expect, it, vi } from 'vitest';
import type { Cell } from '@livedoc/sheets';
import {
  changedText,
  nextMisspelling,
  textCells,
  walkOrder,
  type SpellSheet,
} from './spell-check-walk';

const sheet = (
  id: string,
  texts: Record<string, string | number>,
  hidden: string[] = [],
): SpellSheet => ({
  id,
  layout: { rows: ['r0', 'r1', 'r2'], cols: ['a', 'b'], hiddenRows: hidden },
  cells: new Map(
    Object.entries(texts).map(([key, v]): [string, Cell] => [
      key,
      { input: typeof v === 'number' ? { n: v } : { s: v } },
    ]),
  ),
});

const MISSPELT = new Set(['teh', 'wrod', 'mispelt']);
const check = async (words: readonly string[]) => new Set(words.filter((w) => MISSPELT.has(w)));
const none = () => false;

describe('textCells', () => {
  it('reads text cells across each row then down, leaving out numbers and hidden rows', () => {
    const s = sheet(
      's1',
      { 'r1:b': 'second', 'r0:b': 'first b', 'r0:a': 'first a', 'r2:a': 7, 'r1:a': 'hid' },
      ['r1'],
    );
    expect(textCells(s).map((c) => c.text)).toEqual(['first a', 'first b']);
  });
});

describe('walkOrder', () => {
  it('starts at the active cell, goes through the later sheets, wraps round to the cells before it', () => {
    const one = sheet('s1', { 'r0:a': 'A1', 'r1:a': 'A2', 'r2:a': 'A3' });
    const two = sheet('s2', { 'r0:a': 'two' });
    const zero = sheet('s0', { 'r0:a': 'zero' });
    const order = walkOrder([zero, one, two], { sheetId: 's1', r: 1, c: 0 });
    expect(order.map((c) => c.text)).toEqual(['A2', 'A3', 'two', 'zero', 'A1']);
  });
});

describe('nextMisspelling', () => {
  const order = walkOrder(
    [sheet('s1', { 'r0:a': 'teh cat', 'r1:a': 'a wrod here', 'r2:b': 'fine' })],
    {
      sheetId: 's1',
      r: 0,
      c: 0,
    },
  );

  it('finds the first misspelt word from the offset, with its place', async () => {
    expect(await nextMisspelling(order, 0, check, none)).toEqual({
      sheetId: 's1',
      r: 0,
      c: 0,
      from: 0,
      to: 3,
      word: 'teh',
    });
    expect(await nextMisspelling(order, 1, check, none)).toMatchObject({
      r: 1,
      word: 'wrod',
      from: 2,
    });
  });

  it('wraps round to the start cell’s words before the offset', async () => {
    const skipWrod = (w: string) => w === 'wrod';
    expect(await nextMisspelling(order, 1, check, skipWrod)).toMatchObject({ r: 0, word: 'teh' });
  });

  it('sets aside skipped words, and says null with none left', async () => {
    expect(await nextMisspelling(order, 0, check, () => true)).toBeNull();
  });

  it('asks the checker a step of cells at a time', async () => {
    const spy = vi.fn(check);
    await nextMisspelling(order, 4, spy, none, 1);
    expect(spy.mock.calls[0]![0]).toEqual(['cat']);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe('changedText', () => {
  it('replaces the word where it was, and refuses when it moved', () => {
    const m = { sheetId: 's1', r: 0, c: 0, from: 2, to: 6, word: 'wrod' };
    expect(changedText('a wrod here', m, 'word')).toBe('a word here');
    expect(changedText('a word here', m, 'word')).toBeNull();
  });
});
