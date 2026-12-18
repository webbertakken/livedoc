// live-editing-and-storage.md "The layout": The page order; organising-pages.md "Together".
import { describe, expect, it } from 'vitest';
import type { PageName } from './page-name';
import { PageOrder, type PagePlace } from './page-order';

const STORED: PageName[] = ['p:4', 'p:9', 'p:12', 'p:20'];
const none = new Map<PageName, PagePlace>();

/** The order after `moving` lands at gap `to`, from `places`. */
const moved = (places: Map<PageName, PagePlace>, moving: PageName[], to: number) => {
  const ranks = PageOrder.moveRanks(PageOrder.ranked(STORED, places), moving, to);
  const next = new Map(places);
  for (const [name, rank] of ranks) next.set(name, { ...next.get(name), rank });
  return { ranks, places: next, names: PageOrder.names(STORED, next) };
};

describe('PageOrder', () => {
  it('stands the stored pages at their own ranks, in their order, until one is moved', () => {
    expect(PageOrder.names(STORED, none)).toEqual(STORED);
    expect(PageOrder.ownRank(0) < PageOrder.ownRank(1)).toBe(true);
    expect(PageOrder.ownRank(35) < PageOrder.ownRank(36)).toBe(true);
    expect(PageOrder.ownRank(99_999) < PageOrder.ownRank(100_000)).toBe(true);
    expect(PageOrder.ownRank(0)).toBe('0000i');
  });

  it('moves one page to the front, to the end and between two, setting its rank alone', () => {
    expect(moved(none, ['p:12'], 0).names).toEqual(['p:12', 'p:4', 'p:9', 'p:20']);
    expect(moved(none, ['p:4'], 4).names).toEqual(['p:9', 'p:12', 'p:20', 'p:4']);
    const between = moved(none, ['p:20'], 1);
    expect(between.names).toEqual(['p:4', 'p:20', 'p:9', 'p:12']);
    expect([...between.ranks.keys()]).toEqual(['p:20']);
  });

  it('moves several pages as one, in the order they stand', () => {
    expect(moved(none, ['p:20', 'p:4'], 2).names).toEqual(['p:9', 'p:4', 'p:20', 'p:12']);
  });

  it('changes nothing where the pages already stand at the gap', () => {
    expect(moved(none, ['p:9'], 1).ranks.size).toBe(0);
    expect(moved(none, ['p:9'], 2).ranks.size).toBe(0);
    expect(moved(none, ['p:99'], 0).ranks.size).toBe(0);
  });

  it('keeps the moving page once, whatever two people set its rank to: the later wins', () => {
    const one = moved(none, ['p:4'], 4);
    const other = moved(none, ['p:4'], 2);
    // Both set p:4's rank; the entry holds one, the later.
    const later = new Map<PageName, PagePlace>([...one.places, ['p:4', other.places.get('p:4')!]]);
    expect(PageOrder.names(STORED, later)).toEqual(['p:9', 'p:4', 'p:12', 'p:20']);
  });

  it('lands two people moving different pages to one gap both, ties by name', () => {
    const one = moved(none, ['p:20'], 0);
    const other = moved(none, ['p:12'], 0);
    const both = new Map([...one.places, ...other.places]);
    expect(PageOrder.names(STORED, both)).toEqual(['p:12', 'p:20', 'p:4', 'p:9']);
    // A move into the tie's gap ranks the tied page after the moved, so the gap opens.
    const into = moved(both, ['p:9'], 1);
    expect(into.names).toEqual(['p:12', 'p:9', 'p:20', 'p:4']);
  });

  it('keeps a gap open across many moves into it', () => {
    let places = new Map<PageName, PagePlace>();
    for (let n = 0; n < 200; n += 1) {
      const page = n % 2 === 0 ? 'p:20' : 'p:12';
      places = moved(places, [page], 1).places;
    }
    expect(PageOrder.names(STORED, places)[1]).toBe('p:12');
    for (const place of places.values()) expect(PageOrder.parseRank(place.rank)).toBeDefined();
  });

  it('leaves a deleted page out, and places an inserted page by its rank', () => {
    const places = new Map<PageName, PagePlace>([
      ['p:9', { deleted: true }],
      ['n:abc', { rank: PageOrder.ownRank(0) + 'i' }],
      ['n:none', {}],
    ]);
    expect(PageOrder.names(STORED, places)).toEqual(['p:4', 'n:abc', 'p:12', 'p:20']);
  });

  // organising-pages.md "Together": deletes made at once that leave no page leave the first of them standing.
  it('keeps the first deleted page standing where every page is deleted', () => {
    const all = new Map<PageName, PagePlace>(STORED.map((name) => [name, { deleted: true }]));
    all.set('p:12', { deleted: true, rank: PageOrder.ownRank(0) });
    expect(PageOrder.names(STORED, all)).toEqual(['p:12']);
    const added = new Map<PageName, PagePlace>([['n:a', { rank: '00001', deleted: true }]]);
    expect(PageOrder.names([], added)).toEqual(['n:a']);
    expect(PageOrder.names([], new Map())).toEqual([]);
  });

  it('reads a rank that is no rank as none', () => {
    expect(PageOrder.parseRank('0000i')).toBe('0000i');
    expect(PageOrder.parseRank('00')).toBeUndefined();
    expect(PageOrder.parseRank('A')).toBeUndefined();
    expect(PageOrder.parseRank(3)).toBeUndefined();
  });
});
