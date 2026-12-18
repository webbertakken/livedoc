// organising-pages.md "Moving and duplicating", "In the file": how a copy's marks and fields are named.
import { describe, expect, it } from 'vitest';
import { Mark } from './mark';
import { PageCopy } from './page-copy';
import type { PageName } from './page-name';
import type { PagePlace } from './page-order';

describe('PageCopy', () => {
  it('names a mark of a copy for the copy and the mark, the same each time, as an id a mark may have', () => {
    const name = PageCopy.markName(
      'n:0b8f2c1e-5d0a-4a57-9a31-0c6f4d2e9b11',
      'a long name from another program',
    );
    expect(name).toBe(
      PageCopy.markName(
        'n:0b8f2c1e-5d0a-4a57-9a31-0c6f4d2e9b11',
        'a long name from another program',
      ),
    );
    expect(name).not.toBe(PageCopy.markName('n:0b8f2c1e-5d0a-4a57-9a31-0c6f4d2e9b11', 'o:12'));
    expect(Mark.isId(name)).toBe(true);
  });

  it('numbers a field copy, the first duplicate 2 and each next one past the last', () => {
    expect(PageCopy.fieldName('name', 2)).toBe('name#2');
    expect(PageCopy.nextCopy(new Map())).toBe(2);
    const places = new Map<PageName, PagePlace>([
      ['n:a', { rank: '0000j', from: { page: 'p:4' }, copy: 2 }],
      ['n:b', { rank: '0000k', from: { page: 'p:4' }, copy: 5 }],
    ]);
    expect(PageCopy.nextCopy(places)).toBe(6);
    expect([
      PageCopy.isCopy(2),
      PageCopy.isCopy(1),
      PageCopy.isCopy(2.5),
      PageCopy.isCopy('2'),
    ]).toEqual([true, false, false, false]);
  });
});
