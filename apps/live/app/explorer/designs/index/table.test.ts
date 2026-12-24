import { describe, expect, it } from 'vitest';
import { facetsOf, nextSort, sortRows, type IndexRowFacts } from './table';

// docs/specs/013-workspace/explorer-designs.md "Index".
const NOW = new Date(2026, 11, 24, 15).getTime();
const DAY = 86_400_000;
const doc = (name: string, over: object = {}) =>
  ({ id: name, name, ownerId: 'me', savedAt: NOW, source: null, ...over }) as never;
const row = (name: string, place: string, maker: string, savedAt: number): IndexRowFacts => ({
  document: doc(name, { savedAt }),
  place,
  maker,
});

describe('sorting', () => {
  it('goes up, down, and back to the list’s own order; changes start at the newest', () => {
    const up = nextSort(null, 'name');
    expect(up).toEqual({ column: 'name', descending: false });
    expect(nextSort(up, 'name')).toEqual({ column: 'name', descending: true });
    expect(nextSort(nextSort(up, 'name'), 'name')).toBeNull();
    expect(nextSort(up, 'changed')).toEqual({ column: 'changed', descending: true });
  });

  it('orders by the column, equal rows as they stood', () => {
    const rows = [
      row('Plan 10', 'B', 'You', 3),
      row('Plan 9', 'A', 'You', 1),
      row('Map', 'A', 'You', 2),
    ];
    const names = (sort: Parameters<typeof sortRows>[1]) =>
      sortRows(rows, sort).map((r) => r.document.name);
    expect(names({ column: 'name', descending: false })).toEqual(['Map', 'Plan 9', 'Plan 10']);
    expect(names({ column: 'place', descending: false })).toEqual(['Plan 9', 'Map', 'Plan 10']);
    expect(names({ column: 'changed', descending: true })).toEqual(['Plan 10', 'Map', 'Plan 9']);
    expect(names(null)).toEqual(['Plan 10', 'Plan 9', 'Map']);
  });
});

describe('facetsOf', () => {
  it('offers only what would narrow the list, each with its count', () => {
    const docs = [
      doc('a', { tabKind: 'sheet' }),
      doc('b', { tabKind: 'sheet', savedAt: NOW - 3 * DAY }),
      doc('c', { savedAt: NOW - 40 * DAY }),
    ];
    const facets = facetsOf(docs, 'me', NOW);
    expect(facets.find((f) => f.dimension === 'kind')?.values).toEqual([
      { value: 'sheet', label: 'Spreadsheet', count: 2 },
    ]);
    expect(
      facets.find((f) => f.dimension === 'edited')?.values.map((v) => [v.value, v.count]),
    ).toEqual([
      ['today', 1],
      ['7d', 2],
      ['30d', 2],
    ]);
    expect(facets.some((f) => f.dimension === 'opens-in')).toBe(false);
  });
});
