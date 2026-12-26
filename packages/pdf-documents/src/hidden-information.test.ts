import { describe, expect, it } from 'vitest';
import { HIDDEN_KINDS, HiddenInformation, type HiddenFound } from './hidden-information';

const found = (counts: Partial<Record<(typeof HIDDEN_KINDS)[number], number>>): HiddenFound => ({
  ...HiddenInformation.none(),
  ...Object.fromEntries(
    Object.entries(counts).map(([kind, count]) => [kind, { count, pages: [] }]),
  ),
});

// redaction-and-protection.md "Its dialog".
describe('HiddenInformation', () => {
  it('names every kind, none found', () => {
    const none = HiddenInformation.none();
    expect(Object.keys(none)).toEqual(HIDDEN_KINDS);
    expect(HiddenInformation.kindsFound(none)).toBe(0);
  });

  it('ticks every row that found something, but links and recognised text, and never a listed-only row', () => {
    const all = found({
      metadata: 2,
      links: 3,
      recognisedText: 1,
      overlapping: 4,
      earlierSaves: 1,
    });
    expect([...HiddenInformation.ticked(all)]).toEqual(['metadata', 'earlierSaves']);
    expect(HiddenInformation.kindsFound(all)).toBe(5);
  });

  it('lets a person tick only a row that found something, is not always removed and is not listed only', () => {
    const all = found({ metadata: 1, overlapping: 1, earlierSaves: 1 });
    expect(HiddenInformation.tickable(all, 'metadata')).toBe(true);
    expect(HiddenInformation.tickable(all, 'marks')).toBe(false);
    expect(HiddenInformation.tickable(all, 'overlapping')).toBe(false);
    expect(HiddenInformation.tickable(all, 'earlierSaves')).toBe(false);
    expect(HiddenInformation.always('earlierSaves')).toBe(true);
    expect(HiddenInformation.listedOnly('overlapping')).toBe(true);
  });

  it('ticks what is always removed though none was found', () => {
    expect([...HiddenInformation.ticked(HiddenInformation.none())]).toEqual(['earlierSaves']);
  });

  it('puts warnings first, and only where there are any', () => {
    const rows = HIDDEN_KINDS.filter((kind) => kind !== 'unread' && kind !== 'accessibility');
    expect(HiddenInformation.rows(HiddenInformation.none())).toEqual(rows);
    expect(HiddenInformation.rows(found({ unread: 2 }))).toEqual(['unread', ...rows]);
  });

  it('names pages from one, at most the limit, and how many more', () => {
    const finding = { count: 14, pages: Array.from({ length: 14 }, (_, at) => at) };
    expect(HiddenInformation.pagesNamed(finding)).toEqual({
      pages: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      more: 4,
    });
    expect(HiddenInformation.pagesNamed({ count: 1, pages: [2] })).toEqual({ pages: [3], more: 0 });
  });
});
