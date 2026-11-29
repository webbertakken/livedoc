import { describe, expect, it } from 'vitest';
import type { SheetVersionReadDto } from '@livedoc/api-schema';
import { WorkbookRecord, type SheetJson } from '@livedoc/sheets';
import { VERSION_NO_COLOUR } from '@/lib/office/office-version-list';
import {
  versionChanges,
  versionSheets,
  versionWorkbookRecord,
} from './spreadsheet-version-workbook';

// docs/specs/029-sheets/review.md "Version history": a version drawn as the workbook now with what changed since put
// back; sheet-store.md "The history's api".

const sheet = (id: string, x: Partial<SheetJson> = {}): SheetJson => ({
  id,
  tabId: `${id}-tab`,
  title: id,
  layout: { rows: ['r1', 'r2'], cols: ['c1'] },
  cells: [{ r: 'r1', c: 'c1', i: { n: 1 } }],
  rev: 3,
  createdAt: 0,
  updatedAt: 0,
  updatedBy: { id: '', name: 'Someone', color: '#94a3b8' },
  ...x,
});

const version = {
  id: 'v1',
  kind: 'named',
  name: 'A',
  takenAt: 1,
  takenBy: null,
  restoredFrom: null,
  editors: [],
} as const;

const read = (x: Partial<SheetVersionReadDto>): SheetVersionReadDto => ({
  version: { ...version, editors: [] },
  shape: [{ id: 'one', tabId: 'one-tab', title: 'One' }],
  sheets: {},
  changes: [],
  ...x,
});

describe('versionSheets', () => {
  it('lays each cell, title, layout and order as they were over the sheet now', () => {
    const now = new Map([['one', sheet('one', { title: 'Renamed' })]]);
    const { sheets, gone } = versionSheets(
      now,
      read({
        sheets: {
          one: {
            rev: 3,
            title: 'One',
            layout: JSON.stringify({ frozenRows: 1 }),
            rows: ['r2', 'r1', 'r0'],
            cells: [
              { r: 'r1', c: 'c1', was: { input: '{"n":5}', format: '{"b":true}', note: 'kept' } },
              { r: 'r2', c: 'c1', was: null },
              { r: 'r0', c: 'c1', was: { input: '{"s":"x"}', format: null, note: null } },
            ],
          },
        },
      }),
    );
    expect(gone).toEqual([]);
    expect(sheets).toHaveLength(1);
    const [one] = sheets as [SheetJson];
    expect(one.title).toBe('One');
    expect(one.layout).toEqual({ frozenRows: 1, rows: ['r2', 'r1', 'r0'], cols: ['c1'] });
    expect(one.cells).toEqual([
      { r: 'r1', c: 'c1', i: { n: 5 }, f: { b: true }, n: 'kept' },
      { r: 'r0', c: 'c1', i: { s: 'x' } },
    ]);
  });

  it('draws a sheet deleted since from its stored self, and names one deleted for good', () => {
    const stored = sheet('two', { title: 'Two' });
    const { sheets, gone } = versionSheets(
      new Map([['one', sheet('one')]]),
      read({
        shape: [
          { id: 'one', tabId: 'one-tab', title: 'one' },
          { id: 'two', tabId: 'two-tab', title: 'Two' },
          { id: 'three', tabId: 'three-tab', title: 'Three' },
        ],
        sheets: {
          one: { rev: 3, cells: [] },
          two: { rev: 1, stored, cells: [] },
          three: { rev: 0, gone: true, cells: [] },
        },
      }),
    );
    expect(sheets.map((s) => s.id)).toEqual(['one', 'two']);
    expect(gone).toEqual(['three']);
  });
});

describe('versionChanges', () => {
  it('keys each changed cell by sheet with its writer’s colour, the unrecorded in grey', () => {
    const changes = versionChanges(
      read({
        changes: [
          { sheetId: 'one', r: 'r1', c: 'c1', editor: { key: 'k', name: 'Ann', color: '#e11d48' } },
          { sheetId: 'one', r: 'r2', c: 'c1', editor: { key: null, name: null, color: null } },
        ],
      }),
    );
    expect([...changes.get('one')!.values()]).toEqual(['#e11d48', VERSION_NO_COLOUR]);
  });
});

describe('versionWorkbookRecord', () => {
  it('takes the settings and named functions as they were', () => {
    const now = WorkbookRecord.create({ locale: 'en-GB', timeZone: 'Europe/London' });
    const was = { ...now.settings, locale: 'nl-NL' };
    const record = versionWorkbookRecord(
      now,
      read({ workbook: { settings: JSON.stringify(was), functions: null } }),
    );
    expect(record.settings.locale).toBe('nl-NL');
    expect(record.functions).toBeUndefined();
    expect(versionWorkbookRecord(now, read({}))).toBe(now);
  });
});
