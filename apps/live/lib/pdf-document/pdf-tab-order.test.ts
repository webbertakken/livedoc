// docs/specs/035-pdf-documents/accessibility.md "Keyboard": within a page its marks and links in reading order, lines
// from the top and each line from the left, then its fields in the file's order; page after page.
import { describe, expect, it } from 'vitest';
import { firstStopFrom, inReadingOrder, stopBeside } from './pdf-tab-order';

type Item = { name: string; left: number; top: number; height: number };
const at = (name: string, left: number, top: number, height = 20): Item => ({
  name,
  left,
  top,
  height,
});
const names = (items: readonly Item[]) => items.map((item) => item.name);

describe('inReadingOrder', () => {
  it('reads lines from the top, each line from the left', () => {
    const items = [at('c', 10, 100), at('b', 300, 12), at('a', 20, 10), at('d', 200, 104)];
    expect(names(inReadingOrder(items, (item) => item))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('starts a new line below half the shorter height', () => {
    const items = [at('low', 5, 15, 10), at('high', 100, 0, 20)];
    expect(names(inReadingOrder(items, (item) => item))).toEqual(['high', 'low']);
    expect(inReadingOrder([], (item: Item) => item)).toEqual([]);
  });
});

describe('stopBeside and firstStopFrom', () => {
  const [m1, l1, f1, m2, f2] = ['m1', 'l1', 'f1', 'm2', 'f2'] as const;
  const pages = [
    { stops: [m1, l1], fields: [f1] },
    { stops: [], fields: [] },
    { stops: [m2], fields: [f2] },
  ];

  it('goes from a page’s marks and links to its fields, then the next page', () => {
    expect(stopBeside(pages, m1, false)).toBe(l1);
    expect(stopBeside(pages, l1, false)).toBe(f1);
    expect(stopBeside(pages, f1, false)).toBe(m2);
    expect(stopBeside(pages, f2, false)).toBeNull();
  });

  it('goes back the same way, to nothing before the first', () => {
    expect(stopBeside(pages, m2, true)).toBe(f1);
    expect(stopBeside(pages, m1, true)).toBeNull();
    expect(stopBeside(pages, 'gone', true)).toBeNull();
  });

  it('finds the first stop from a page on, a field where it has no marks', () => {
    expect(firstStopFrom(pages, 1)).toBe(m2);
    expect(firstStopFrom([{ stops: [], fields: [f1] }], 0)).toBe(f1);
    expect(firstStopFrom(pages, 3)).toBeNull();
    expect(firstStopFrom(pages, -2)).toBe(m1);
  });
});
