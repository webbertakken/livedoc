import { beforeEach, describe, expect, it } from 'vitest';
import type {
  SheetVersionListDto,
  SheetVersionRestoreDto,
  SheetVersionWriteDto,
  WorkbookSheetAddResponse,
} from '@livedoc/api-schema';
import type { SheetJson, SheetWrite } from '@livedoc/sheets';
import { restoredTabOrder } from '../sheet-history/restore';
import { workbookKit, type KitCall, type WorkbookKit } from './workbook-test-kit';

// docs/specs/029-sheets/sheet-store.md "Restoring a version" (D549, D550, D551) and "The history's api".

let kit: WorkbookKit;
const R = (i: number) => kit.layout.rows[i]!;
const C = (i: number) => kit.layout.cols[i]!;
const set = (r: number, n: number, c = 0): SheetWrite => ({
  kind: 'cells',
  cells: [{ r: R(r), c: C(c), i: { n } }],
});
const call = (init: KitCall) => kit.call(init);
const nameNow = async (name: string) =>
  (
    await (
      await call({ path: '/book/workbook/versions', body: { name } })
    ).json<SheetVersionWriteDto>()
  ).version;
const restore = (id: string, as: Partial<KitCall> = {}) =>
  call({ path: `/book/workbook/versions/${id}`, ...as });
const restored = async (id: string) => {
  const res = await restore(id);
  expect(res.status, await res.clone().text()).toBe(200);
  return res.json<SheetVersionRestoreDto>();
};
// The workbook as a person reads it: each sheet on a tab, in tab order, its title, order and cells.
const workbook = async () => {
  const sheets = await kit.sheets('book');
  const order = kit.sql.sql
    .prepare(
      `SELECT dt.tab_id, t.name FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
        WHERE dt.document_id = 'book' ORDER BY dt.order_index`,
    )
    .all() as { tab_id: string; name: string }[];
  return order.map(({ tab_id, name }) => {
    const s = sheets.find((x) => x.tabId === tab_id) as SheetJson;
    return {
      tab: name,
      title: s.title,
      rows: s.layout.rows,
      hidden: s.layout.hidden ?? false,
      cells: [...s.cells].sort((a, b) => (a.r + a.c).localeCompare(b.r + b.c)),
    };
  });
};

beforeEach(async () => {
  kit = workbookKit();
  await kit.call({
    path: '',
    body: kit.document('book', true, [
      { r: kit.layout.rows[0]!, c: kit.layout.cols[0]!, i: { n: 1 } },
    ]),
  });
  kit.sql.sql.exec(
    "INSERT INTO share_links (code, document_id, role, tab_id, created_at) VALUES ('EDIT', 'book', 'edit', NULL, 1);" +
      "INSERT INTO share_links (code, document_id, role, tab_id, created_at) VALUES ('VIEW', 'book', 'view', NULL, 1);",
  );
});

describe('restoring a spreadsheet’s version', () => {
  it('puts back its cells, order and title, and takes a version before and one of the result', async () => {
    await kit.write('book', set(1, 2));
    const was = await workbook();
    const chosen = await nameNow('Agreed');
    await kit.write('book', set(0, 9));
    await kit.write('book', set(2, 3));
    await kit.write('book', { kind: 'cells', cells: [{ r: R(1), c: C(0) }] });
    await kit.write('book', { kind: 'layout', changes: [{ k: 'deleteRows', ids: [R(0)] }] });
    await kit.write('book', { kind: 'title', title: 'Costs' });

    const body = await restored(chosen.id);
    expect(await workbook()).toEqual(was);
    expect(body.before).toMatchObject({ kind: 'automatic', takenBy: null, restoredFrom: null });
    expect(body.version).toMatchObject({
      kind: 'automatic',
      restoredFrom: chosen.id,
      takenBy: { name: 'Webber' },
    });
    const list = await (
      await call({ method: 'GET', path: '/book/workbook/versions' })
    ).json<SheetVersionListDto>();
    expect(list.versions.slice(0, 2).map((v) => v.id)).toEqual([body.version.id, body.before.id]);
    // The restore is the restorer’s write: the version of its result names them.
    expect(body.version.editors).toEqual([expect.objectContaining({ name: 'Webber' })]);
    expect(list.versions.find((v) => v.id === body.before.id)!.editors).toEqual([
      expect.objectContaining({ name: 'Webber' }),
    ]);
  });

  it('is undone by restoring the version taken before it, and redone by the result', async () => {
    const chosen = await nameNow('Start');
    await kit.write('book', set(0, 5));
    await kit.write('book', { kind: 'title', title: 'Later' });
    const later = await workbook();
    const { before, version } = await restored(chosen.id);
    const start = await workbook();
    expect(start).not.toEqual(later);

    await restored(before.id);
    expect(await workbook()).toEqual(later);
    await restored(version.id);
    expect(await workbook()).toEqual(start);
  });

  it('keeps a write stored after it on top, and puts back one stored before it', async () => {
    const chosen = await nameNow('Start');
    await kit.write('book', set(0, 5));
    await restored(chosen.id);
    await kit.write('book', set(1, 7));
    const cells = (await kit.sheets('book'))[0]!.cells;
    expect(cells.find((c) => c.r === R(0))?.i).toEqual({ n: 1 });
    expect(cells.find((c) => c.r === R(1))?.i).toEqual({ n: 7 });
  });

  it('puts back a sheet deleted since in its place and removes one added since, keeping it', async () => {
    const added = await call({ path: '/book/workbook/sheets', body: { name: 'Two' } });
    const two = (await added.json<WorkbookSheetAddResponse>()).sheet;
    const was = await workbook();
    const chosen = await nameNow('Both');
    expect((await call({ method: 'DELETE', path: `/book/workbook/sheets/${two.id}` })).status).toBe(
      204,
    );
    const three = (
      await (
        await call({ path: '/book/workbook/sheets', body: { name: 'Three' } })
      ).json<WorkbookSheetAddResponse>()
    ).sheet;
    await call({ path: '/book/workbook/sheets/bookSheet/move', body: { after: three.tabId } });

    kit.relayed.length = 0;
    await restored(chosen.id);
    expect(await workbook()).toEqual(was);
    // The sheet added since waits for Undo, as any deleted sheet.
    const kept = kit.sql.sql
      .prepare('SELECT count(*) AS n FROM sheets WHERE id = ?')
      .get(three.id) as { n: number };
    expect(kept.n).toBe(1);
    expect(kit.relayed).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'sheets', sheetId: two.id, created: true }),
        expect.objectContaining({ kind: 'sheets', sheetId: three.id, deleted: true }),
      ]),
    );
  });

  it('tells every open editor to read the sheets it changed again', async () => {
    const chosen = await nameNow('Start');
    await kit.write('book', set(0, 5));
    kit.relayed.length = 0;
    await restored(chosen.id);
    expect(kit.relayed).toContainEqual(
      expect.objectContaining({ kind: 'sheets', sheetId: 'bookSheet', refetch: true }),
    );
    // And every open Version history panel to read the list again.
    expect(kit.relayed).toContainEqual({ kind: 'sheet-versions' });
  });

  it('puts back the workbook’s settings', async () => {
    const before = await call({ method: 'GET', path: '/book/workbook' });
    const settings = (await before.json<{ workbook: { settings: object } }>()).workbook.settings;
    const chosen = await nameNow('Start');
    await call({
      method: 'PUT',
      path: '/book/workbook/settings',
      body: { settings: { ...settings, locale: 'nl-NL' } },
    });
    await restored(chosen.id);
    const after = await call({ method: 'GET', path: '/book/workbook' });
    expect((await after.json<{ workbook: { settings: object } }>()).workbook.settings).toEqual(
      settings,
    );
  });

  // docs/specs/006-document/locked-tabs.md
  it('is refused while the tab of one of its sheets is locked', async () => {
    const chosen = await nameNow('Start');
    await kit.write('book', set(0, 5));
    kit.sql.sql.exec(
      "UPDATE tabs SET data = json_set(data, '$.locked', json('true')), rev = rev + 1",
    );
    const was = await workbook();
    const res = await restore(chosen.id);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: 'element_locked' });
    expect(await workbook()).toEqual(was);
  });

  it('is refused while a protection the restorer is not admitted by holds', async () => {
    const chosen = await nameNow('Start');
    await kit.write('book', {
      kind: 'layout',
      changes: [{ k: 'protection', id: 'prot01', protection: { id: 'prot01', can: 'owner' } }],
    });
    const res = await restore(chosen.id, { owner: 'e', code: 'EDIT' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'restore_protected' });
    // The owner is admitted.
    expect((await restore(chosen.id)).status).toBe(200);
  });

  it('is refused when every sheet of the version was deleted for good', async () => {
    const chosen = await nameNow('Start');
    await call({ path: '/book/workbook/sheets', body: { name: 'Two' } });
    await call({ method: 'DELETE', path: '/book/workbook/sheets/bookSheet' });
    // The sweep deletes a sheet whose tab went long ago.
    kit.sql.sql.exec("DELETE FROM sheets WHERE id = 'bookSheet'");
    const res = await restore(chosen.id);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'version_gone' });
  });

  it('is refused for a version not the spreadsheet’s, and to a Viewer', async () => {
    const missing = await restore('nope');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'version_not_found' });
    const chosen = await nameNow('Start');
    expect((await restore(chosen.id, { owner: 'v', code: 'VIEW' })).status).toBe(403);
  });
});

describe('the tab order after a restore', () => {
  it('drops the tabs removed and puts the version’s back in its order', () => {
    expect(restoredTabOrder(['a', 'x', 'c', 'n'], new Set(['n']), ['a', 'b', 'c'])).toEqual([
      'a',
      'b',
      'x',
      'c',
    ]);
    expect(restoredTabOrder(['c', 'a'], new Set(), ['a', 'c'])).toEqual(['a', 'c']);
    expect(restoredTabOrder(['n'], new Set(['n']), ['a'])).toEqual(['a']);
    expect(restoredTabOrder(['x', 'c'], new Set(), ['a', 'c'])).toEqual(['x', 'a', 'c']);
  });
});
