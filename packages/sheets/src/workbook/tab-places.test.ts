// docs/specs/029-sheets/spreadsheet.md "Sheets in the sheet bar": where a sheet tab lands, and goes back.
import { describe, expect, it } from 'vitest';
import { landingAfter, tabsWithInserted } from './tab-places';

const tabs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const ids = (ts: readonly { id: string }[]) => ts.map((t) => t.id);

describe('tabsWithInserted', () => {
  it('puts the tab after the one named, first for none, last for one not there', () => {
    expect(ids(tabsWithInserted(tabs, { id: 'n' }, 'a'))).toEqual(['a', 'n', 'b', 'c']);
    expect(ids(tabsWithInserted(tabs, { id: 'n' }, 'c'))).toEqual(['a', 'b', 'c', 'n']);
    expect(ids(tabsWithInserted(tabs, { id: 'n' }, null))).toEqual(['n', 'a', 'b', 'c']);
    expect(ids(tabsWithInserted(tabs, { id: 'n' }, 'gone'))).toEqual(['a', 'b', 'c', 'n']);
  });

  it('never holds the tab twice', () => {
    expect(ids(tabsWithInserted(tabs, { id: 'a' }, 'c'))).toEqual(['b', 'c', 'a']);
  });
});

describe('landingAfter', () => {
  it('goes back after the nearest earlier tab still there, else first', () => {
    expect(landingAfter(tabs, ['a', 'b'])).toBe('b');
    expect(landingAfter([{ id: 'a' }, { id: 'c' }], ['a', 'b'])).toBe('a');
    expect(landingAfter([{ id: 'c' }], ['a', 'b'])).toBeNull();
    expect(landingAfter(tabs, [])).toBeNull();
  });
});
