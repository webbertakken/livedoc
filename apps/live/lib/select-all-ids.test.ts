import { describe, expect, it } from 'vitest';
import { createShape, type Tab } from '@livedoc/document';
import { selectAllIds } from './select-all-ids';

describe('selectAllIds', () => {
  const at = (id: string, x: number) => ({ ...createShape('square', x, 0), id });
  // Stored pages (a tab once in Pages mode) narrow nothing: the whole tab is selected.
  const tab = {
    elements: [at('a', -50), at('b', 950), at('c', 960)],
    pages: [{ id: 'p1', orientation: 'portrait' }],
  } as unknown as Pick<Tab, 'elements'>;

  it('selects every element the tab has', () => {
    expect(selectAllIds(tab, new Set()).size).toBe(3);
  });

  it('leaves the inert ones out (a hidden or locked layer)', () => {
    expect([...selectAllIds(tab, new Set(['c']))].sort()).toEqual(['a', 'b']);
  });
});
