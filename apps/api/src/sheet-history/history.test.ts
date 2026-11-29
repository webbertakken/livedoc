import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHEET_VERSION_EVERY_MS } from '@livedoc/sheets';
import { workbookKit, type WorkbookKit } from '../routes/workbook-test-kit';
import { readCellHistory } from './cell-history';
import { readVersion } from './read';
import { listVersions, nameCurrentVersion } from './versions';

// docs/specs/029-sheets/sheet-store.md "History": the log every write leaves, versions as marks in it, and a version
// read back as the workbook was.

let kit: WorkbookKit;
let r0: string, r1: string, c0: string, c1: string;
const env = () => kit.sql.env;
const WEBBER = { id: 'k-webber', name: 'Webber', color: '#3b82f6' };

const rows = (table: string, id: string) =>
  kit.sql.sql
    .prepare(`SELECT * FROM ${table} WHERE document_id = ? ORDER BY rowid`)
    .all(id)
    .map((row) => ({ ...row }));

const make = (id: string, spreadsheet = true) =>
  kit.call({
    path: '',
    body: kit.document(id, spreadsheet, [{ r: r0, c: c0, i: { n: 1 } }]),
  });

beforeEach(() => {
  kit = workbookKit();
  [r0, r1] = kit.layout.rows as [string, string];
  [c0, c1] = kit.layout.cols as [string, string];
});
afterEach(() => vi.useRealTimers());

describe('the history of a spreadsheet', () => {
  it('records what a write replaced, under its writer', async () => {
    await make('book');
    expect(
      (await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 2 } }] })).status,
    ).toBe(200);
    const cells = rows('sheet_history_cells', 'book');
    expect(cells).toHaveLength(1);
    expect(cells[0]).toMatchObject({ row_id: r0, col_id: c0, existed: 1, input: '{"n":1}' });
    const writes = rows('sheet_history_writes', 'book').filter((w) => w.seq === cells[0]!.seq);
    expect(writes).toEqual([expect.objectContaining({ by_name: 'Webber', by_color: '#3b82f6' })]);
  });

  it('keeps no writer for a write that changed nothing', async () => {
    await make('book');
    // Making the sheet is its maker's write; writing what a cell holds already is no one's.
    const made = rows('sheet_history_writes', 'book');
    await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 1 } }] });
    expect(rows('sheet_history_cells', 'book')).toEqual([]);
    expect(rows('sheet_history_writes', 'book')).toEqual(made);
  });

  // A sheet's making logs none of its cells; a cell made by a later write in the same window is that write's.
  it('records a cell made after the write that made its sheet', async () => {
    await make('book');
    expect(rows('sheet_history_cells', 'book')).toEqual([]);
    await kit.write('book', { kind: 'cells', cells: [{ r: r1, c: c1, i: { s: 'first' } }] });
    await kit.write('book', { kind: 'cells', cells: [{ r: r1, c: c1, i: { s: 'second' } }] });
    const history = await readCellHistory(env(), 'book', 'bookSheet', r1, c1);
    expect(history.trimmed).toBe(false);
    expect(history.steps.map((s) => [s.cell?.input, s.editor.name])).toEqual([
      ['{"s":"second"}', 'Webber'],
      ['{"s":"first"}', 'Webber'],
    ]);
  });

  it('records nothing for a Plan Sheet', async () => {
    await make('plan', false);
    await kit.write('plan', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 2 } }] });
    expect(rows('sheet_history_cells', 'plan')).toEqual([]);
    expect(rows('sheet_history_stamp', 'plan')).toEqual([]);
  });

  it('reads a version back as the workbook was', async () => {
    await make('book');
    await kit.write('book', { kind: 'cells', cells: [{ r: r1, c: c1, i: { s: 'kept' } }] });
    const named = await nameCurrentVersion(env(), 'book', 'Before', WEBBER, Date.now());
    if (!('id' in named)) throw new Error('not named');
    await kit.write('book', {
      kind: 'cells',
      cells: [
        { r: r0, c: c0, i: { n: 5 } },
        { r: r1, c: c0, i: { s: 'new' } },
      ],
    });
    await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 6 } }] });
    await kit.write('book', { kind: 'layout', changes: [{ k: 'deleteRows', ids: [r1] }] });
    await kit.write('book', { kind: 'title', title: 'Renamed' });

    const delta = await readVersion(env(), 'book', named.id);
    const sheet = delta!.sheets['bookSheet']!;
    const byCell = Object.fromEntries(sheet.cells.map((c) => [`${c.r}:${c.c}`, c.was]));
    expect(byCell).toEqual({
      [`${r0}:${c0}`]: { input: '{"n":1}', format: null, note: null },
      [`${r1}:${c0}`]: null,
      [`${r1}:${c1}`]: { input: '{"s":"kept"}', format: null, note: null },
    });
    expect(sheet.title).toBe('Sheet1');
    expect(sheet.axes?.r[0]).toContain(r1);
    expect(delta!.shape).toEqual([{ id: 'bookSheet', tabId: 'bookt', title: 'Sheet1' }]);
  });

  it('names the newest version when nothing was written since it', async () => {
    await make('book');
    await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 2 } }] });
    const first = await nameCurrentVersion(env(), 'book', 'One', WEBBER, Date.now());
    const second = await nameCurrentVersion(env(), 'book', 'Two', WEBBER, Date.now());
    expect(second).toEqual(first);
    const { versions } = await listVersions(env(), 'book');
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ kind: 'named', name: 'Two' });
    expect(versions[0]!.editors).toEqual([
      { key: expect.any(String), name: 'Webber', color: '#3b82f6' },
    ]);
  });

  it('takes an automatic version with the write that ends a window', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
    await make('book');
    await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 2 } }] });
    expect((await listVersions(env(), 'book')).versions).toEqual([]);
    vi.setSystemTime(1_000_000 + SHEET_VERSION_EVERY_MS);
    await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 3 } }] });
    const { versions } = await listVersions(env(), 'book');
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ kind: 'automatic', takenBy: null });
    // The version holds both writes: nothing differs from it now.
    const delta = await readVersion(env(), 'book', versions[0]!.id);
    expect(delta!.sheets).toEqual({});
  });
});
