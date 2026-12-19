// organising-pages.md "Page labels": ranges by their first pages, the labels they give, Page labels' Apply, ranges
// passed on as their first pages move or go, and the ranges a bake writes.
import { describe, expect, it } from 'vitest';
import { PageLabels, type PageLabelEntry, type PageLabelRange } from './page-labels';
import type { PageName } from './page-name';

const p = (n: number): PageName => `p:${n}`;
const order = (...ns: number[]) => ns.map(p);
const range = (style: PageLabelRange['style'], prefix = '', start = 1): PageLabelRange => ({
  style,
  prefix,
  start,
});
const starts = (...pairs: [number, PageLabelRange][]) =>
  new Map(pairs.map(([n, r]) => [p(n), r] as const));

describe('PageLabels.format', () => {
  it('writes each style as the reader writes it', () => {
    expect(PageLabels.format(range('1', 'A-'), 3)).toBe('A-3');
    expect(PageLabels.format(range('i'), 4)).toBe('iv');
    expect(PageLabels.format(range('I'), 1994)).toBe('MCMXCIV');
    expect(PageLabels.format(range('a'), 2)).toBe('b');
    expect(PageLabels.format(range('A'), 26)).toBe('Z');
    expect(PageLabels.format(range('none', 'Cover'), 7)).toBe('Cover');
  });

  it('repeats M past 3,999 and doubles letters past z', () => {
    expect(PageLabels.format(range('I'), 4000)).toBe('MMMM');
    expect(PageLabels.format(range('a'), 27)).toBe('aa');
    expect(PageLabels.format(range('A'), 28)).toBe('BB');
    expect(PageLabels.format(range('a'), 53)).toBe('aaa');
  });
});

describe('PageLabels.parseEntry', () => {
  it('reads a range set here, or false for a file range taken away', () => {
    expect(PageLabels.parseEntry({ style: 'i', prefix: 'x', start: 3 })).toEqual(
      range('i', 'x', 3),
    );
    expect(PageLabels.parseEntry(false)).toBe(false);
  });

  it('reads anything else as none', () => {
    for (const value of [
      undefined,
      true,
      'i',
      { style: 'v', prefix: '', start: 1 },
      { style: 'i', prefix: 'x'.repeat(65), start: 1 },
      { style: 'i', prefix: '', start: 0 },
      { style: 'i', prefix: '', start: 1.5 },
      { style: 'i', prefix: '', start: 100_000 },
      { style: 'i', prefix: 3, start: 1 },
    ])
      expect(PageLabels.parseEntry(value)).toBeUndefined();
  });
});

describe('PageLabels.labels', () => {
  it('runs each range from its first page to the next range', () => {
    const labelled = PageLabels.labels(
      order(1, 2, 3, 4, 5),
      starts([1, range('i')], [3, range('1', 'A-')]),
    );
    expect(labelled).toEqual(['i', 'ii', 'A-1', 'A-2', 'A-3']);
  });

  it('gives no label before every range, nor an empty one', () => {
    expect(PageLabels.labels(order(1, 2, 3), starts([2, range('none')]))).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('follows the live order, not the stored one', () => {
    // Page 3 stands first, its range up to page 1's.
    expect(PageLabels.labels(order(3, 1, 2), starts([1, range('i')], [3, range('1')]))).toEqual([
      '1',
      'i',
      'ii',
    ]);
  });
});

describe('PageLabels.starts', () => {
  it('lays the entries over the file: a range set here, or the file range taken away', () => {
    const file = PageLabels.fileStarts(order(1, 2, 3), [
      { at: 0, range: range('i') },
      { at: 2, range: range('1') },
    ]);
    const entries = new Map<PageName, PageLabelEntry>([
      [p(2), range('A')],
      [p(3), false],
    ]);
    expect([...PageLabels.starts(file, entries)]).toEqual([
      [p(1), range('i')],
      [p(2), range('A')],
    ]);
  });

  it('reads a file range past the stored pages as none', () => {
    expect(PageLabels.fileStarts(order(1), [{ at: 4, range: range('i') }]).size).toBe(0);
  });
});

describe('PageLabels.applied', () => {
  const pages = order(1, 2, 3, 4, 5, 6);

  it('starts a range at the first page and keeps the next page labelled as it was', () => {
    const now = starts([1, range('i')], [4, range('1')]);
    const next = PageLabels.applied(pages, now, 1, 2, range('A', 'S-'));
    expect(PageLabels.labels(pages, next)).toEqual(['i', 'S-A', 'S-B', '1', '2', '3']);
    // The next page started a range already: it is left as it is.
    expect(next.get(p(4))).toEqual(range('1'));
  });

  it('continues the range the next page was in, at its number', () => {
    const now = starts([1, range('1')]);
    const next = PageLabels.applied(pages, now, 1, 2, range('i'));
    expect(PageLabels.labels(pages, next)).toEqual(['1', 'i', 'ii', '4', '5', '6']);
    expect(next.get(p(4))).toEqual(range('1', '', 4));
  });

  it('keeps a page with no label called by its number', () => {
    const next = PageLabels.applied(pages, new Map(), 0, 1, range('i'));
    expect(PageLabels.labels(pages, next)).toEqual(['i', 'ii', null, null, null, null]);
  });

  it('takes away the ranges starting within the pages chosen', () => {
    const now = starts([1, range('i')], [2, range('A')], [3, range('1')]);
    const next = PageLabels.applied(pages, now, 0, pages.length - 1, range('1', 'P'));
    expect([...next]).toEqual([[p(1), range('1', 'P')]]);
  });
});

describe('PageLabels.passedOn', () => {
  it("passes a moved first page's range to the page standing at its place", () => {
    const before = order(1, 2, 3, 4);
    const now = starts([1, range('i')], [3, range('1')]);
    // Page 3, the body's first, moved to the end.
    const after = order(1, 2, 4, 3);
    const next = PageLabels.passedOn(before, after, now, new Set([p(3)]));
    expect(PageLabels.labels(after, next)).toEqual(['i', 'ii', '1', '2']);
    expect(next.has(p(3))).toBe(false);
  });

  it("passes a deleted first page's range to the page that followed it", () => {
    const before = order(1, 2, 3, 4);
    const now = starts([1, range('i')], [3, range('1')]);
    const after = order(1, 2, 4);
    const next = PageLabels.passedOn(before, after, now, new Set([p(3)]));
    expect(PageLabels.labels(after, next)).toEqual(['i', 'ii', '1']);
  });

  it('counts the pages deleted before it in its place', () => {
    const before = order(1, 2, 3, 4);
    const now = starts([3, range('1')]);
    const after = order(1, 4);
    const next = PageLabels.passedOn(before, after, now, new Set([p(2), p(3)]));
    expect([...next]).toEqual([[p(4), range('1')]]);
  });

  it('lets the range go where the page there starts one of its own, or no page stands there', () => {
    const before = order(1, 2, 3);
    expect([
      ...PageLabels.passedOn(
        before,
        order(1, 3),
        starts([2, range('i')], [3, range('1')]),
        new Set([p(2)]),
      ),
    ]).toEqual([[p(3), range('1')]]);
    expect(
      PageLabels.passedOn(before, order(1, 2), starts([3, range('1')]), new Set([p(3)])).size,
    ).toBe(0);
  });

  it('keeps every range at its place when every page is reversed', () => {
    const before = order(1, 2, 3, 4);
    const now = starts([1, range('i')], [3, range('1')]);
    const after = order(4, 3, 2, 1);
    const next = PageLabels.passedOn(before, after, now, new Set(before));
    expect(PageLabels.labels(after, next)).toEqual(['i', 'ii', '1', '2']);
  });
});

describe('PageLabels.entryChanges', () => {
  const file = starts([1, range('i')], [3, range('1')]);

  it('writes only what differs from the file and the entries there', () => {
    const wanted = starts([1, range('i')], [2, range('A')]);
    expect(PageLabels.entryChanges(file, new Map(), wanted)).toEqual(
      new Map<PageName, PageLabelEntry>([
        [p(2), range('A')],
        [p(3), false],
      ]),
    );
  });

  it('takes an entry away where the file says the same, and leaves alone what holds already', () => {
    const entries = new Map<PageName, PageLabelEntry>([
      [p(1), range('I')],
      [p(2), range('A')],
    ]);
    expect([
      ...PageLabels.entryChanges(
        file,
        entries,
        starts([1, range('i')], [2, range('A')], [3, range('1')]),
      ),
    ]).toEqual([[p(1), null]]);
  });
});

describe('PageLabels.written', () => {
  it("writes each range at its first page's place, those that only continue left out", () => {
    expect(
      PageLabels.written(
        order(1, 2, 3, 4),
        starts([1, range('i')], [2, range('i', '', 2)], [3, range('1')]),
      ),
    ).toEqual([
      { at: 0, range: range('i') },
      { at: 2, range: range('1') },
    ]);
  });

  it('starts with 1, 2, 3 where no range starts at the first page', () => {
    expect(PageLabels.written(order(1, 2, 3), starts([2, range('A')]))).toEqual([
      { at: 0, range: range('1') },
      { at: 1, range: range('A') },
    ]);
  });

  it('writes none where no range is left in the order', () => {
    expect(PageLabels.written(order(1, 2), starts([9, range('A')]))).toEqual([]);
  });

  it('leaves out a range of no style that repeats the one before it', () => {
    expect(
      PageLabels.written(order(1, 2, 3), starts([1, range('none', 'C')], [2, range('none', 'C')])),
    ).toEqual([{ at: 0, range: range('none', 'C') }]);
  });
});

describe('PageLabels.written, pages called by their numbers', () => {
  it('writes a page with an empty label as its number', () => {
    expect(
      PageLabels.written(order(1, 2, 3, 4), starts([1, range('i')], [3, range('none')])),
    ).toEqual([
      { at: 0, range: range('i') },
      { at: 2, range: range('1', '', 3) },
    ]);
  });
});

describe('PageLabels.kept', () => {
  const places = [
    { at: 0, range: range('i') },
    { at: 3, range: range('1', 'A-') },
  ];

  it('keeps each kept page its label', () => {
    // Pages ii, iii and A-2 of i, ii, iii, A-1, A-2.
    expect(PageLabels.kept(places, 5, [1, 2, 4])).toEqual([
      { at: 0, range: range('i', '', 2) },
      { at: 2, range: range('1', 'A-', 2) },
    ]);
  });

  it('keeps none where the file has none', () => {
    expect(PageLabels.kept([], 5, [1, 2])).toEqual([]);
  });
});
