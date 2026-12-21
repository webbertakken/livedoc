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
      ['n:abc', { rank: PageOrder.ownRank(0) + 'i', from: { page: 'p:9' } }],
      ['n:none', { from: { page: 'p:4' } }],
      ['n:nowhere', { rank: PageOrder.ownRank(0) + 'j' }],
    ]);
    expect(PageOrder.names(STORED, places)).toEqual(['p:4', 'n:abc', 'p:12', 'p:20']);
  });

  // organising-pages.md "Together": deletes made at once that leave no page leave the first of them standing.
  it('keeps the first deleted page standing where every page is deleted', () => {
    const all = new Map<PageName, PagePlace>(STORED.map((name) => [name, { deleted: true }]));
    all.set('p:12', { deleted: true, rank: PageOrder.ownRank(0) });
    expect(PageOrder.names(STORED, all)).toEqual(['p:12']);
    const added = new Map<PageName, PagePlace>([
      ['n:a', { rank: '00001', deleted: true, from: { size: [595, 842] } }],
    ]);
    expect(PageOrder.names([], added)).toEqual(['n:a']);
    expect(PageOrder.names([], new Map())).toEqual([]);
  });

  it('reads a rank that is no rank as none', () => {
    expect(PageOrder.parseRank('0000i')).toBe('0000i');
    expect(PageOrder.parseRank('00')).toBeUndefined();
    expect(PageOrder.parseRank('A')).toBeUndefined();
    expect(PageOrder.parseRank(3)).toBeUndefined();
  });

  // live-editing-and-storage.md "The layout": An inserted page stands where its from leads to a stored page or a size.
  it('stands an inserted page only where its source leads somewhere, never round to itself', () => {
    const places = new Map<PageName, PagePlace>([
      ['n:copy', { rank: '0000j', from: { page: 'p:4' } }],
      ['n:copy-of-copy', { rank: '0000k', from: { page: 'n:copy' } }],
      ['n:blank', { rank: '0003j', from: { size: [100, 200] } }],
      ['n:loop-a', { rank: '0001j', from: { page: 'n:loop-b' } }],
      ['n:loop-b', { rank: '0001k', from: { page: 'n:loop-a' } }],
      ['n:orphan', { rank: '0002j', from: { page: 'n:gone' } }],
    ]);
    expect(PageOrder.names(STORED, places)).toEqual([
      'p:4',
      'n:copy',
      'n:copy-of-copy',
      'p:9',
      'p:12',
      'p:20',
      'n:blank',
    ]);
  });

  it('lists the inserted pages each after the page it copies, a deleted source kept', () => {
    const places = new Map<PageName, PagePlace>([
      ['n:a', { rank: '0000k', from: { page: 'n:z' }, copy: 3 }],
      ['n:z', { rank: '0000j', from: { page: 'p:4' }, copy: 2, deleted: true }],
      ['n:b', { rank: '0003j', from: { size: [100, 200] } }],
      ['n:x', { rank: '0003k', from: { page: 'n:missing' } }],
    ]);
    expect(PageOrder.inserted(STORED, places)).toEqual([
      { name: 'n:z', from: { page: 'p:4' }, copy: 2 },
      { name: 'n:a', from: { page: 'n:z' }, copy: 3 },
      { name: 'n:b', from: { size: [100, 200] } },
    ]);
  });

  it('reads a long chain of copies of copies in one walk', () => {
    const places = new Map<PageName, PagePlace>();
    for (let n = 0; n < 5_000; n += 1)
      places.set(`n:c${n}`, {
        rank: `0004${n.toString(36)}i`,
        from: { page: n === 0 ? 'p:4' : `n:c${n - 1}` },
      });
    expect(PageOrder.inserted(STORED, places)).toHaveLength(5_000);
    expect(PageOrder.inserted(STORED, places)[0]!.name).toBe('n:c0');
  });

  it('ranks pages inserted at a gap between the pages either side', () => {
    const ranked = PageOrder.ranked(STORED, none);
    const { ranks, moved: along } = PageOrder.insertRanks(ranked, 2, 1);
    expect(along.size).toBe(0);
    const places = new Map<PageName, PagePlace>([
      ['n:a', { rank: ranks[0]!, from: { page: 'p:4' } }],
      ['n:b', { rank: ranks[1]!, from: { page: 'p:4' } }],
    ]);
    expect(PageOrder.names(STORED, places)).toEqual(['p:4', 'n:a', 'n:b', 'p:9', 'p:12', 'p:20']);
    const start = PageOrder.insertRanks(ranked, 1, 0).ranks[0]!;
    const end = PageOrder.insertRanks(ranked, 1, 9).ranks[0]!;
    places.set('n:s', { rank: start, from: { size: [10, 10] } });
    places.set('n:e', { rank: end, from: { size: [10, 10] } });
    const names = PageOrder.names(STORED, places);
    expect(names[0]).toBe('n:s');
    expect(names.at(-1)).toBe('n:e');
  });

  it('moves along a page that ties with the page before the gap, so the inserted pages land in it', () => {
    const tied = new Map<PageName, PagePlace>([['p:12', { rank: PageOrder.ownRank(1) }]]);
    const ranked = PageOrder.ranked(STORED, tied);
    expect(ranked.map(({ name }) => name)).toEqual(['p:4', 'p:12', 'p:9', 'p:20']);
    const { ranks, moved: along } = PageOrder.insertRanks(ranked, 1, 2);
    const places = new Map<PageName, PagePlace>(tied);
    places.set('n:a', { rank: ranks[0]!, from: { page: 'p:4' } });
    for (const [name, rank] of along) places.set(name, { rank });
    expect(PageOrder.names(STORED, places)).toEqual(['p:4', 'p:12', 'n:a', 'p:9', 'p:20']);
  });

  // organising-pages.md "Moving and duplicating": Reverse order.
  it('reverses the pages by the ranks of their places, naming only those that change', () => {
    const ranked = PageOrder.ranked(STORED, none);
    const target = [...STORED].reverse();
    const ranks = PageOrder.orderRanks(ranked, target);
    expect(ranks.size).toBe(4);
    const places = new Map<PageName, PagePlace>([...ranks].map(([name, rank]) => [name, { rank }]));
    expect(PageOrder.names(STORED, places)).toEqual(target);
    const odd: PageName[] = ['p:4', 'p:12', 'p:9', 'p:20'];
    expect([...PageOrder.orderRanks(ranked, odd).keys()]).toEqual(['p:12', 'p:9']);
  });

  it('gives every page its own rank in the new order where two pages tie', () => {
    const tied = new Map<PageName, PagePlace>([['p:12', { rank: PageOrder.ownRank(1) }]]);
    const ranked = PageOrder.ranked(STORED, tied);
    const target = ranked.map(({ name }) => name).reverse();
    const places = new Map<PageName, PagePlace>(tied);
    for (const [name, rank] of PageOrder.orderRanks(ranked, target)) places.set(name, { rank });
    expect(PageOrder.names(STORED, places)).toEqual(target);
  });
});
