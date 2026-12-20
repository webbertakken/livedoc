import { describe, expect, it } from 'vitest';
import { FieldCalculationOrder } from './field-calculation-order';
import type { FieldCalculation } from './field-scripts/behaviour';

const sum = (...fields: string[]): FieldCalculation => ({ kind: 'simple', fn: 'SUM', fields });
const plus = (left: string, right: string): FieldCalculation => ({
  kind: 'notation',
  notation: {
    kind: 'operation',
    operator: '+',
    left: { kind: 'field', name: left },
    right: { kind: 'field', name: right },
  },
});

// building-fields.md "Tab order and calculation order": The order set.
describe('FieldCalculationOrder.parse', () => {
  it('reads an order of full names', () => {
    expect(FieldCalculationOrder.parse({ order: ['Total', 'a.b'] })).toEqual(['Total', 'a.b']);
  });

  it('reads a malformed order as none', () => {
    expect(FieldCalculationOrder.parse(null)).toBeNull();
    expect(FieldCalculationOrder.parse({ order: [] })).toBeNull();
    expect(FieldCalculationOrder.parse({ order: ['Total', 'Total'] })).toBeNull();
    expect(FieldCalculationOrder.parse({ order: ['Total', ''] })).toBeNull();
    expect(FieldCalculationOrder.parse({ order: ['a..b'] })).toBeNull();
    expect(FieldCalculationOrder.parse({ order: 'Total' })).toBeNull();
  });
});

// building-fields.md "Tab order and calculation order": a field the order set does not name follows those it names.
describe('FieldCalculationOrder.asked', () => {
  it('is none where the file gives none and none is set', () => {
    expect(FieldCalculationOrder.asked(null, ['b'], null)).toBeNull();
  });

  it('puts the fields built after the file order', () => {
    expect(FieldCalculationOrder.asked(['a'], ['b', 'a'], null)).toEqual({
      names: ['a', 'b'],
      othersAfter: false,
    });
  });

  it('puts the order set first, then the file order, then the fields built', () => {
    expect(FieldCalculationOrder.asked(['a', 'b'], ['c', 'd'], ['c', 'b'])).toEqual({
      names: ['c', 'b', 'a', 'd'],
      othersAfter: false,
    });
  });

  it('puts the form order, the fields built among it, after an order set where the file gives none', () => {
    expect(FieldCalculationOrder.asked(null, ['c'], ['b'])).toEqual({
      names: ['b'],
      othersAfter: true,
    });
  });
});

describe('FieldCalculationOrder.resolve', () => {
  it('is the form order where none is asked', () => {
    expect(FieldCalculationOrder.resolve(null, ['a', 'b'])).toEqual(['a', 'b']);
  });

  it('is the names asked alone, or with the form order after', () => {
    const names = ['b', 'a'];
    expect(FieldCalculationOrder.resolve({ names, othersAfter: false }, ['a', 'c', 'b'])).toEqual(
      names,
    );
    expect(FieldCalculationOrder.resolve({ names, othersAfter: true }, ['a', 'c', 'b'])).toEqual([
      'b',
      'a',
      'c',
    ]);
  });
});

// building-fields.md "Tab order and calculation order": The calculation order's list.
describe('FieldCalculationOrder.calculated', () => {
  it('lists the calculated fields in the order resolved, each once', () => {
    const fields = [
      { name: 'Total', calculation: sum('a') },
      { name: 'a', calculation: null },
      { name: 'Sub', calculation: sum('a') },
      { name: 'Sub', calculation: sum('a') },
    ];
    expect(FieldCalculationOrder.calculated(fields, ['Sub', 'Total'])).toEqual(['Sub', 'Total']);
    expect(FieldCalculationOrder.calculated(fields, ['Gone', 'Total'])).toEqual(['Total']);
  });
});

describe('FieldCalculationOrder.moved', () => {
  it('moves a name up or down, null at an end', () => {
    expect(FieldCalculationOrder.moved(['a', 'b', 'c'], 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(FieldCalculationOrder.moved(['a', 'b', 'c'], 'b', 'down')).toEqual(['a', 'c', 'b']);
    expect(FieldCalculationOrder.moved(['a', 'b'], 'a', 'up')).toBeNull();
    expect(FieldCalculationOrder.moved(['a', 'b'], 'b', 'down')).toBeNull();
    expect(FieldCalculationOrder.moved(['a'], 'x', 'up')).toBeNull();
  });
});

// building-fields.md "Tab order and calculation order": a calculation reading a field calculated later is flagged.
describe('FieldCalculationOrder.readsLater', () => {
  it('names the first field read that calculates later', () => {
    const of = new Map<string, FieldCalculation>([
      ['Total', plus('Sub', 'Tax')],
      ['Tax', sum('Sub')],
      ['Sub', sum('a', 'b')],
    ]);
    const flagged = FieldCalculationOrder.readsLater(['Total', 'Tax', 'Sub'], (name) =>
      of.get(name),
    );
    expect([...flagged]).toEqual([
      ['Total', 'Sub'],
      ['Tax', 'Sub'],
    ]);
  });

  it('flags a field read by a name its parent holds', () => {
    const of = new Map<string, FieldCalculation>([
      ['Total', sum('rows')],
      ['rows.one', sum('a')],
    ]);
    const flagged = FieldCalculationOrder.readsLater(['Total', 'rows.one'], (name) => of.get(name));
    expect(flagged.get('Total')).toBe('rows.one');
  });

  it('flags nothing in an order that reads forward', () => {
    const of = new Map<string, FieldCalculation>([
      ['Sub', sum('a')],
      ['Total', sum('Sub')],
    ]);
    expect(FieldCalculationOrder.readsLater(['Sub', 'Total'], (name) => of.get(name)).size).toBe(0);
  });
});
