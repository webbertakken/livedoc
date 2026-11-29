import { beforeEach, describe, expect, it } from 'vitest';
import type {
  SheetCellHistoryDto,
  SheetVersionListDto,
  SheetVersionReadDto,
  SheetVersionWriteDto,
} from '@livedoc/api-schema';
import { SHEET_VERSION_NAME_MAX_CHARS } from '@livedoc/sheets';
import { workbookKit, type WorkbookKit } from './workbook-test-kit';

// docs/specs/029-sheets/sheet-store.md "The history's api"; review.md "Who may do what" (Editors only).

let kit: WorkbookKit;
let r0: string, r1: string, c0: string;
const versions = (path = '', init: { method?: string; body?: unknown; owner?: string } = {}) =>
  kit.call({ method: 'GET', path: `/book/workbook/versions${path}`, ...init });

beforeEach(async () => {
  kit = workbookKit();
  [r0, r1] = kit.layout.rows as [string, string];
  [c0] = kit.layout.cols as [string];
  await kit.call({ path: '', body: kit.document('book', true, [{ r: r0, c: c0, i: { n: 1 } }]) });
});

describe('a spreadsheet’s versions over the api', () => {
  it('lists none before any is taken', async () => {
    const res = await versions();
    expect(res.status).toBe(200);
    expect(await res.json<SheetVersionListDto>()).toEqual({ versions: [], trimmed: null });
  });

  it('names the current version, reads it back as it was, and renames and unnames it', async () => {
    await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 2 } }] });
    const named = await versions('', { method: 'POST', body: { name: ' Budget agreed ' } });
    expect(named.status).toBe(200);
    const { version } = await named.json<SheetVersionWriteDto>();
    expect(version).toMatchObject({ kind: 'named', name: 'Budget agreed' });
    expect(version.editors).toEqual([
      { key: expect.any(String), name: 'Webber', color: '#3b82f6' },
    ]);

    await kit.write('book', {
      kind: 'cells',
      cells: [
        { r: r0, c: c0, i: { n: 3 } },
        { r: r1, c: c0, i: { n: 4 } },
      ],
    });
    const read = await (await versions(`/${version.id}`)).json<SheetVersionReadDto>();
    expect(read.shape).toEqual([{ id: 'bookSheet', tabId: 'bookt', title: 'Sheet1' }]);
    expect(read.sheets['bookSheet']!.cells).toEqual(
      expect.arrayContaining([
        { r: r0, c: c0, was: { input: '{"n":2}', format: null, note: null } },
        { r: r1, c: c0, was: null },
      ]),
    );
    expect(read.changes).toEqual([
      {
        sheetId: 'bookSheet',
        r: r0,
        c: c0,
        editor: { key: expect.any(String), name: 'Webber', color: '#3b82f6' },
      },
    ]);

    const renamed = await versions(`/${version.id}`, { method: 'PUT', body: { name: 'Final' } });
    expect((await renamed.json<SheetVersionWriteDto>()).version.name).toBe('Final');
    const unnamed = await versions(`/${version.id}`, { method: 'PUT', body: { name: '' } });
    expect((await unnamed.json<SheetVersionWriteDto>()).version).toMatchObject({
      kind: 'automatic',
      name: null,
    });
  });

  it('answers an order changed since whole, as it was', async () => {
    const { version } = await (
      await versions('', { method: 'POST', body: { name: 'Before' } })
    ).json<SheetVersionWriteDto>();
    await kit.write('book', { kind: 'layout', changes: [{ k: 'deleteRows', ids: [r1] }] });
    const read = await (await versions(`/${version.id}`)).json<SheetVersionReadDto>();
    expect(read.sheets['bookSheet']!.rows).toEqual(kit.layout.rows);
    expect(read.sheets['bookSheet']!.cols).toBeUndefined();
  });

  it('refuses a name too long, an empty current name and a version not the spreadsheet’s', async () => {
    const long = 'x'.repeat(SHEET_VERSION_NAME_MAX_CHARS + 1);
    expect((await versions('', { method: 'POST', body: { name: long } })).status).toBe(400);
    const empty = await versions('', { method: 'POST', body: { name: '  ' } });
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ error: 'version_name_invalid' });
    const missing = await versions('/nope');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'version_not_found' });
  });

  it('is an Editor’s alone', async () => {
    expect((await versions('', { owner: 'stranger' })).status).toBeGreaterThanOrEqual(403);
  });

  it('is a spreadsheet’s alone', async () => {
    await kit.call({ path: '', body: kit.document('plan', false) });
    const res = await kit.call({ method: 'GET', path: '/plan/workbook/versions' });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'workbook_not_found' });
  });
});

describe('a cell’s edit history over the api', () => {
  it('steps back through what each write left, newest first', async () => {
    await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, i: { n: 2 } }] });
    await kit.write('book', { kind: 'cells', cells: [{ r: r0, c: c0, f: { b: true } }] });
    const res = await kit.call({
      method: 'GET',
      path: `/book/sheets/bookSheet/history?r=${r0}&c=${c0}`,
    });
    expect(res.status).toBe(200);
    const history = await res.json<SheetCellHistoryDto>();
    expect(history.steps.map((s) => [s.what, s.cell?.input, s.editor.name])).toEqual([
      ['format', '{"n":2}', 'Webber'],
      ['value', '{"n":2}', 'Webber'],
    ]);
    // The seeded value was left by a write the history does not hold.
    expect(history.trimmed).toBe(true);
  });

  it('has none for a cell never written', async () => {
    const res = await kit.call({
      method: 'GET',
      path: `/book/sheets/bookSheet/history?r=${r1}&c=${c0}`,
    });
    expect(await res.json<SheetCellHistoryDto>()).toEqual({ steps: [], trimmed: false });
  });
});
