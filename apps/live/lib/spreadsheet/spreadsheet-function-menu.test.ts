import { describe, expect, it } from 'vitest';
import { FUNCTION_CATEGORY, FUNCTION_NAMES } from '@livedoc/sheets';
import type { OfficeEntry, OfficeItem, OfficeSubmenu } from '@/lib/office/office-catalogue';
import { catalogueItems } from '@/lib/office/office-catalogue';
import { findTools } from '@/lib/office/tool-finder';
import { FUNCTION_ITEMS, functionMenuEntries } from './spreadsheet-function-menu';
import { spreadsheetMenus } from './spreadsheet-menus';

const entries = functionMenuEntries();
const items = (list: readonly OfficeEntry[]) =>
  list.filter((e): e is OfficeItem => e.kind === 'item');
const submenus = (list: readonly OfficeEntry[]) =>
  list.filter((e): e is OfficeSubmenu => e.kind === 'submenu');

// inserted-objects.md "Functions".
describe('the Function menu', () => {
  it('opens with SUM, AVERAGE, COUNT, MAX and MIN, then All, then the categories in order', () => {
    expect(items(entries).map((i) => i.label)).toEqual(['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN']);
    expect(entries[5]).toEqual({ kind: 'separator' });
    expect(submenus(entries).map((s) => s.label)).toEqual([
      'All',
      'Array',
      'Database',
      'Date',
      'Engineering',
      'Filter',
      'Financial',
      'Google',
      'Info',
      'Logical',
      'Lookup',
      'Math',
      'Operator',
      'Parser',
      'Statistical',
      'Text',
      'Web',
      'OpenFormula',
      'Plan Cards',
    ]);
  });

  it("lists every built function A to Z under All, and each under its category's submenu", () => {
    const [all, ...categories] = submenus(entries);
    expect(items(all!.entries).map((i) => i.label)).toEqual([...FUNCTION_NAMES].sort());
    for (const category of categories) {
      const names = items(category.entries).map((i) => i.label);
      expect(names).toEqual([...names].sort());
      for (const name of names)
        expect(FUNCTION_CATEGORY[name]?.toLowerCase()).toBe(category.label.toLowerCase());
    }
    expect(categories.flatMap((c) => c.entries).length).toBe(FUNCTION_NAMES.length);
  });

  it('offers no left-out function', () => {
    expect(Object.values(FUNCTION_ITEMS)).not.toContain('GOOGLEFINANCE');
    expect(Object.values(FUNCTION_ITEMS)).not.toContain('AI');
  });

  it("gives every place its own id, each naming its function, a Participant's and built", () => {
    const all = catalogueItems([{ id: 'insert', label: 'Insert', entries }]);
    expect(new Set(all.map(({ item }) => item.id)).size).toBe(all.length);
    for (const { item } of all) {
      expect(FUNCTION_ITEMS[item.id]).toBe(item.label);
      expect(item.level).toBe('participate');
      expect(item.status).toBe('built');
    }
  });

  it('lets Search the Menus find a function once, under its category (D807)', () => {
    const found = findTools(
      catalogueItems([{ id: 'insert', label: 'Insert', entries }]),
      'SUM',
      50,
    ).filter(({ item }) => item.label === 'SUM');
    expect(found.map(({ path }) => path)).toEqual([['Insert', 'Math']]);
  });

  it('is Insert › Function in the menus', () => {
    const insert = spreadsheetMenus('xlsx', 'en-GB').find((m) => m.id === 'insert')!;
    const fn = insert.entries.find((e) => e.kind === 'submenu' && e.id === 'insert-function');
    expect(fn).toMatchObject({ label: 'Function', entries });
  });
});
