// docs/specs/029-sheets/formulas.md "Left-out functions" (D578): the functions LiveDoc never runs, and a formula's
// cached value as stored and as shown.
import { describe, expect, it } from 'vitest';
import { parseFormula } from './parse';
import {
  cachedScalar,
  cachedValueOf,
  LEFT_OUT_FUNCTIONS,
  leftOutCalls,
  leftOutWhy,
  readCachedValue,
} from './left-out-functions';

const ast = (text: string) => {
  const parsed = parseFormula(text);
  if (!parsed.ok) throw new Error(text);
  return parsed.ast;
};

describe('left-out functions', () => {
  it('names Google’s services and assistant, and DDE', () => {
    expect([...LEFT_OUT_FUNCTIONS].sort()).toEqual([
      'AI',
      'DDE',
      'DETECTLANGUAGE',
      'GOOGLEFINANCE',
      'GOOGLETRANSLATE',
    ]);
    expect(leftOutWhy('GOOGLEFINANCE')).toBe('GOOGLEFINANCE isn’t available in LiveDoc.');
  });

  it('finds the left-out functions a formula calls, however deep, once each and in order', () => {
    expect(
      leftOutCalls(ast('=GOOGLETRANSLATE(A1)&GOOGLEFINANCE("X")*SUM(GOOGLEFINANCE("Y"))')),
    ).toEqual(['GOOGLEFINANCE', 'GOOGLETRANSLATE']);
    expect(leftOutCalls(ast('=SUM(A1:A3)'))).toEqual([]);
  });

  it('reads a cached value, refusing what is not one', () => {
    expect(readCachedValue({ n: 1.5 })).toEqual({ n: 1.5 });
    expect(readCachedValue({ s: 'Bonjour' })).toEqual({ s: 'Bonjour' });
    expect(readCachedValue({ b: false })).toEqual({ b: false });
    expect(readCachedValue({ e: '#N/A' })).toEqual({ e: '#N/A' });
    for (const bad of [
      null,
      1,
      {},
      { n: Infinity },
      { s: 1 },
      { e: '#NOPE' },
      { n: 1, s: 'x' },
      [],
    ])
      expect(readCachedValue(bad)).toBeNull();
  });

  it('turns a file’s value into a cached value and a cached value into what the cell shows', () => {
    expect(cachedValueOf({ k: 'n', v: 2 })).toEqual({ n: 2 });
    expect(cachedValueOf({ k: 's', v: 'a' })).toEqual({ s: 'a' });
    expect(cachedValueOf({ k: 'b', v: true })).toEqual({ b: true });
    expect(cachedValueOf({ k: 'e', v: '#N/A' })).toEqual({ e: '#N/A' });
    expect(cachedScalar({ n: 2 })).toBe(2);
    expect(cachedScalar({ s: 'a' })).toBe('a');
    expect(cachedScalar({ b: true })).toBe(true);
    expect(cachedScalar({ e: '#N/A' })).toEqual({ e: '#N/A' });
  });
});
