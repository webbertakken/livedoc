import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  catalogueFaults,
  catalogueItems,
  SHELL_BOUND_ITEMS,
  type OfficeEntry,
  type OfficeItem,
  type OfficeSubmenu,
} from '@/lib/office/office-catalogue';
import {
  CONVERT_ITEM_ID,
  DOWNLOAD_ITEMS,
  NUMBER_FORMAT_ITEMS,
  SHEET_DOWNLOAD_ITEMS,
  spreadsheetMenus,
} from './spreadsheet-menus';
import { FUNCTION_ITEMS } from './spreadsheet-function-menu';
import { SPREADSHEET_SHORTCUTS } from './spreadsheet-shortcuts';
import { ZOOM_ITEMS } from './spreadsheet-zoom';

// The parity matrix's menu rows (docs/specs/029-sheets/parity-matrix.md): each a menu, its words and its status.
const MATRIX = readFileSync(
  resolve(__dirname, '../../../../docs/specs/029-sheets/parity-matrix.md'),
  'utf8',
);
const ROWS = MATRIX.split('\n')
  .map((line) => line.split('|').map((cell) => cell.trim()))
  .filter((cells) => /^[A-Z][a-z]+ menu$/.test(cells[1] ?? ''))
  .map((cells) => ({ menu: cells[1]!.replace(' menu', ''), words: cells[2]!, status: cells[3]! }));

const MINOR = new Set([
  'a',
  'an',
  'and',
  'as',
  'by',
  'for',
  'in',
  'of',
  'on',
  'or',
  'over',
  'the',
  'to',
  'with',
]);

// surface.md D125: the row's words before any parentheses, in Title Case.
const titleCase = (words: string) =>
  words
    .split(' ')
    .map((w, i) => (i > 0 && MINOR.has(w) ? w : w[0]!.toUpperCase() + w.slice(1)))
    .join(' ');
const headOf = (words: string) => titleCase(words.replace(/\s*\(.*$/, ''));

// D126: a row naming Google reads as LiveDoc's own.
// D126; and Move to Bin is LiveDoc's Trash, named as LiveDoc names it (files-and-print.md "Copies, sharing and
// publishing").
const LIVEDOC_WORDS: Record<string, string> = {
  'Sheets Help': 'Help',
  'Move to Bin': 'Move to Trash',
};

const labels = (entries: readonly OfficeEntry[]) =>
  entries.flatMap((e) => (e.kind === 'separator' ? [] : [e.label]));

describe('spreadsheetMenus', () => {
  const menus = spreadsheetMenus('ods', 'en-GB');

  it('draws Google’s menus in order, Extensions left out (C3)', () => {
    expect(menus.map((m) => m.label)).toEqual([
      'File',
      'Edit',
      'View',
      'Insert',
      'Format',
      'Data',
      'Tools',
      'Help',
    ]);
  });

  // settings.md "Accessibility settings" (D576): after Help only while screen reader support is on.
  it('adds the Accessibility menu after Help while screen reader support is on', () => {
    const on = spreadsheetMenus('ods', 'en-GB', [], null, true);
    expect(on.at(-1)!.label).toBe('Accessibility');
    expect(on.at(-2)!.label).toBe('Help');
    expect(on.at(-1)!.entries.flatMap((e) => (e.kind === 'item' ? [e.id] : []))).toEqual([
      'read-row',
      'read-column',
      'accessibility-settings',
    ]);
  });

  it('holds one entry per planned matrix row, in its order, and none for a row left out (D125, D126)', () => {
    expect(ROWS.length).toBeGreaterThan(90);
    for (const menu of menus) {
      const rows = ROWS.filter((row) => row.menu === menu.label);
      const planned = rows
        .filter((row) => !row.status.startsWith('left out'))
        .map((row) => LIVEDOC_WORDS[headOf(row.words)] ?? headOf(row.words));
      // File › Convert and Keep a PDF copy are LiveDoc's own (files-and-print.md "Converting", "Download"), no rows
      // of Google's.
      const own = labels(
        menu.entries.filter(
          (e) => e.kind === 'separator' || (e.id !== CONVERT_ITEM_ID && e.id !== 'keep-pdf-copy'),
        ),
      );
      expect(own, menu.label).toEqual(planned);
      for (const row of rows.filter((r) => r.status.startsWith('left out')))
        expect(own, row.words).not.toContain(headOf(row.words));
    }
  });

  it('makes a row listing choices a submenu of them (D125)', () => {
    const entry = (menu: string, label: string) =>
      menus
        .find((m) => m.label === menu)!
        .entries.find((e) => e.kind !== 'separator' && e.label === label) as OfficeSubmenu;
    expect(labels(entry('Edit', 'Paste Special').entries)).toEqual([
      'Values Only',
      'Format Only',
      'Formula Only',
      'Conditional Formatting Only',
      'Data Validation Only',
      'Transposed',
      'Column Widths Only',
      'All Except Borders',
    ]);
    const freeze = entry('View', 'Freeze').entries;
    expect(freeze.map((e) => (e.kind === 'separator' ? '-' : e.label))).toEqual([
      'No Rows',
      '1 Row',
      '2 Rows',
      'Up to Row',
      '-',
      'No Columns',
      '1 Column',
      '2 Columns',
      'Up to Column',
    ]);
    expect(labels(entry('Format', 'Number').entries)).toEqual([
      ...NUMBER_FORMAT_ITEMS.map((i) => i.label),
      'Custom Currency',
      'Custom Date and Time',
      'Custom Number Format',
    ]);
  });

  it('lists Download’s formats and names the format Convert goes to, an Editor’s', () => {
    const file = menus[0]!.entries;
    const download = file.find((e) => e.kind === 'submenu' && e.id === 'download') as OfficeSubmenu;
    expect(labels(download.entries)).toEqual([
      'Microsoft Excel (.xlsx)',
      'OpenDocument (.ods)',
      'Flat OpenDocument (.fods)',
      'PDF (.pdf)',
      'Web Page (.html, zipped)',
      'Comma-separated values (.csv, current sheet)',
      'Tab-separated values (.tsv, current sheet)',
    ]);
    expect(DOWNLOAD_ITEMS.map((i) => i.format)).toEqual(['xlsx', 'ods', 'fods']);
    expect(SHEET_DOWNLOAD_ITEMS.map((i) => i.format)).toEqual(['csv', 'tsv']);
    const convert = (format: 'ods' | 'fods' | 'xlsx') =>
      catalogueItems(spreadsheetMenus(format, 'en-GB')).find(
        ({ item }) => item.id === CONVERT_ITEM_ID,
      )!.item;
    expect(convert('ods').label).toBe('Convert to Excel (.xlsx)');
    expect(convert('fods').label).toBe('Convert to Excel (.xlsx)');
    expect(convert('xlsx').label).toBe('Convert to OpenDocument (.ods)');
    expect(convert('xlsx').level).toBe('edit');
  });

  it('uses every id once and names only shortcuts its registry holds', () => {
    const items = catalogueItems(menus).map(({ item }) => item.id);
    expect(
      catalogueFaults(menus, { bound: items, shortcuts: SPREADSHEET_SHORTCUTS.map((r) => r.id) }),
    ).toEqual([]);
  });

  it('gives a Participant only what writes values, and a Viewer only what reads (surface.md "Menu bar")', () => {
    const byLevel = (level: OfficeItem['level']) =>
      catalogueItems(menus)
        .filter(({ item }) => item.level === level && item.status === 'built')
        .map(({ item }) => item.id);
    expect(byLevel('participate')).toEqual([
      'undo',
      'redo',
      'cut',
      'paste',
      'paste-values-only',
      'delete-values',
      // View › Comments: someone who comments's (review.md "In the grid", D802).
      'hide-comments',
      'minimise-comments',
      'show-all-comments',
      // Insert › Function: each place starts a function in a cell (inserted-objects.md "Functions").
      ...Object.keys(FUNCTION_ITEMS),
      // Insert › Comment: an Editor's and a Participant's (review.md "Who may do what").
      'insert-comment',
      // Tools › Notification Settings › Comment Notifications: Settings at Notifications (settings.md, D569).
      'comment-notifications',
    ]);
    expect(byLevel('view')).toEqual([
      // File › New: anyone's, each in a new browser tab (templates.md "Where they show").
      'new-spreadsheet',
      'new-from-template',
      'open',
      // File › Make a Copy: anyone who reads (files-and-print.md "Who may do what").
      'make-a-copy',
      ...DOWNLOAD_ITEMS.map((i) => i.id),
      // Download › PDF, Web Page and Print: anyone who reads (files-and-print.md "Who may do what").
      'download-pdf',
      'download-html',
      ...SHEET_DOWNLOAD_ITEMS.map((i) => i.id),
      // File › Keep a PDF copy in LiveDoc: anyone who may download (files-and-print.md "Download").
      'keep-pdf-copy',
      // File › Details: anyone's (files-and-print.md "Copies, sharing and publishing").
      'details',
      'print',
      'copy',
      // Edit › Find and Replace: a Viewer's finds only (data-tools.md "Find and replace").
      'find-and-replace',
      // View › Show › Formula Bar: the person's own (surface.md "Formula bar", D801).
      'show-formula-bar',
      'show-formulas',
      // View › Show › Protected Ranges: the person's own view (data-tools.md "Protected ranges").
      'show-protected-ranges',
      'expand-all-row-groups',
      'collapse-all-row-groups',
      'expand-all-column-groups',
      'collapse-all-column-groups',
      ...ZOOM_ITEMS.map((i) => i.id),
      'full-screen',
      // Data › Create Group by View and Create Filter View: anyone's, temporary for a Viewer (data-tools.md "Filters,
      // filter views and slicers", "Group by view").
      'create-group-by-view',
      'create-filter-view',
      // Data › Protect Sheets and Ranges: its list read by everyone (data-tools.md "Protected ranges").
      'protect-sheets-and-ranges',
      // Data › Named Ranges and Named Functions: read by everyone (data-tools.md "Named ranges and named functions").
      'named-ranges',
      'named-functions',
      'column-stats',
      // Tools › Manage Form: the open sheet's form, opened or its link read as its own editors read it (settings.md
      // "Manage Form", D821).
      'manage-form-edit',
      'manage-form-live',
      'manage-form-send',
      // Tools › Spelling › Personal Dictionary: each person's own words (settings.md "Spelling").
      'personal-dictionary',
      // Tools › Suggestion Controls: each person's own switches (settings.md "Suggestion controls").
      'enable-autocomplete',
      'enable-named-function-suggestions',
      // Tools › Accessibility: anyone's (settings.md "Accessibility settings").
      'accessibility',
      'search-the-menus',
      // Help's pages: anyone's (office-shell.md "Help's pages").
      'help',
      'report-abuse',
      'privacy-policy',
      'terms-of-service',
      // Help › Function List: the function reference (contextual-help-links.md "Spreadsheets").
      'function-list',
      'keyboard-shortcuts',
    ]);
  });

  // keyboard-shortcuts.md: each item Google gives keys to names its row; a built item's row runs or is heard.
  it('names the shortcut rows of the items Google gives keys to', () => {
    const shortcutOf = new Map(catalogueItems(menus).map(({ item }) => [item.id, item.shortcut]));
    expect(shortcutOf.get('undo')).toBe('undo');
    expect(shortcutOf.get('copy')).toBe('copy');
    expect(shortcutOf.get('bold')).toBe('bold');
    expect(shortcutOf.get('align-centre')).toBe('center-align');
    expect(shortcutOf.get('number-time')).toBe('format-as-time');
    expect(shortcutOf.get('keyboard-shortcuts')).toBe('show-common-keyboard-shortcuts');
    const statusOf = new Map(SPREADSHEET_SHORTCUTS.map((r) => [r.id, r.status]));
    const builtOnSpecified = catalogueItems(menus).filter(
      ({ item }) =>
        item.status === 'built' && item.shortcut && statusOf.get(item.shortcut) === 'specified',
    );
    expect(builtOnSpecified).toEqual([]);
  });

  it('leaves the shell’s own items to the shell', () => {
    const ids = catalogueItems(menus).map(({ item }) => item.id);
    // Help's pages are the shell's for every kind (office-shell.md "Help's pages"); Report abuse is drawn where the
    // deployment takes reports (abuse-reports.md "Where").
    expect(SHELL_BOUND_ITEMS.filter((id) => ids.includes(id))).toEqual([
      'help',
      'privacy-policy',
      'terms-of-service',
      'report-abuse',
      'open',
      'rename',
      'move-to-trash',
      'make-a-copy',
      'share-with-others',
      'search-the-menus',
      'keyboard-shortcuts',
    ]);
  });
});

// formatting.md "Number formats" (D190): each Number item shows its example in the workbook's locale.
describe('the Number menu’s examples', () => {
  const notes = (locale: string) =>
    Object.fromEntries(
      catalogueItems(spreadsheetMenus('ods', locale))
        .filter(({ item }) => item.id.startsWith('number-'))
        .map(({ item }) => [item.id, item.note]),
    );

  it('draws each example as the grid would, none for Automatic and Plain Text', () => {
    expect(notes('en-GB')).toEqual({
      'number-automatic': undefined,
      'number-plain-text': undefined,
      'number-number': '1,000.12',
      'number-percent': '10.12%',
      'number-scientific': '1.00E+03',
      'number-accounting': '£ (1,000.12)',
      'number-financial': '(1,000.12)',
      'number-currency': '£1,000.12',
      'number-currency-rounded': '£1,000',
      'number-date': '26/09/2008',
      'number-time': '15:59:00',
      'number-date-time': '26/09/2008, 15:59',
      'number-duration': '24:01:00',
    });
    expect(notes('en-US')['number-date']).toBe('09/26/2008');
    expect(notes('de-DE')['number-number']).toBe('1.000,12');
  });

  it('builds Financial and Currency Rounded', () => {
    const status = (id: string) =>
      catalogueItems(spreadsheetMenus('ods', 'en-GB')).find(({ item }) => item.id === id)?.item
        .status;
    expect(status('number-financial')).toBe('built');
    expect(status('number-currency-rounded')).toBe('built');
  });
});

// formatting.md "Number formats" (D194): the recently used follow Duration, each with its example.
describe('the Number menu\u2019s recently used', () => {
  const numberEntries = (codes: readonly string[]) => {
    const format = spreadsheetMenus('ods', 'en-GB', codes).find((m) => m.id === 'format')!;
    const number = format.entries.find((e) => e.kind === 'submenu' && e.id === 'number');
    return number?.kind === 'submenu' ? number.entries : [];
  };

  it('lists each code after Duration, with its example, and nothing for none', () => {
    const entries = numberEntries(['0.0"kg"']);
    const at = entries.findIndex((e) => e.kind === 'item' && e.id === 'number-duration');
    expect(entries[at + 1]).toEqual({ kind: 'separator' });
    expect(entries[at + 2]).toMatchObject({
      id: 'number-recent-0',
      label: '0.0"kg"',
      note: '1000.1kg',
      status: 'built',
      checkable: 'radio',
    });
    expect(entries[at + 3]).toEqual({ kind: 'separator' });
    const none = numberEntries([]);
    const end = none.findIndex((e) => e.kind === 'item' && e.id === 'number-duration');
    expect(none[end + 2]).toMatchObject({ id: 'custom-currency' });
  });
});

describe('Data › Change View', () => {
  const dataOf = (views: readonly string[] | null) =>
    spreadsheetMenus('xlsx', 'en-GB', [], views).find((m) => m.id === 'data')!;
  it('lists the sheet’s views, then Close View and Save as Filter View, only while there is one or a filter', () => {
    expect(JSON.stringify(dataOf(null))).not.toContain('change-view');
    const ids = catalogueItems([dataOf(['Big', 'Small'])])
      .filter(({ path }) => path.includes('Change View'))
      .map(({ item }) => `${item.id}:${item.label}`);
    expect(ids).toEqual([
      'filter-view-0:Big',
      'filter-view-1:Small',
      'close-filter-view:Close View',
      'save-as-filter-view:Save as Filter View',
    ]);
  });
});
