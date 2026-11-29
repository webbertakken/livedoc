import { emptyLayout, type SheetChart, type SheetLayout } from '@livedoc/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NETWORK_T0 } from '../test-room-network';
import { DOCUMENT_MIGRATED_CLOSE, DOCUMENT_MIGRATED_REASON } from '@livedoc/api-schema';
import {
  migrationRoom,
  openEditor,
  rows,
  sheetEl,
} from '../sheets-migration/test-sheet-migration-room';
import { ROOM_EDITS_KEY } from './room-edits';

// docs/specs/029-sheets/migration.md "The run": a room migrates its document in one transaction through its gate,
// keeping the way back first ("The way back") and reading back what it wrote before it lands ("Its checks").

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NETWORK_T0);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

let n = 7;
const rand = () => (n = (n * 16807 + 11) % 2147483647) / 2147483647;

describe('a room running the Sheets migration', () => {
  it('makes a document of Sheet tabs a spreadsheet in place, its cells untouched, keeping the way back', async () => {
    const layout = emptyLayout(rand, 4, 3);
    const second = emptyLayout(rand, 2, 2);
    const chart = {
      id: 'el-c',
      type: 'shape',
      shape: 'bar-chart',
      x: 0,
      y: 0,
      width: 420,
      height: 280,
      chartSource: {
        sheetId: 'budgetSheet',
        range: { r1: layout.rows[0], c1: layout.cols[0], r2: layout.rows[2], c2: layout.cols[1] },
      },
      sheetAnchor: { x: 10, y: 10 },
    };
    const { room, sql } = await migrationRoom(
      [
        {
          id: 't',
          name: 'Budget',
          extra: {
            kind: 'sheet',
            elements: [sheetEl('el-s', 'budgetSheet'), sheetEl('el-2', 'copySheet'), chart],
          },
        },
      ],
      [
        {
          id: 'budgetSheet',
          tabId: 't',
          title: 'Budget',
          layout: { ...layout, setupPending: true } satisfies SheetLayout,
          cells: [
            { r: layout.rows[0]!, c: layout.cols[0]!, i: { n: 1 }, f: { b: true } },
            // A cell holding only a format.
            { r: layout.rows[1]!, c: layout.cols[1]!, f: { b: true } },
          ],
        },
        { id: 'copySheet', tabId: 't', title: 'Copy', layout: second, cells: [] },
      ],
    );
    const cellsBefore = rows(sql, 'SELECT row_id, col_id, input FROM sheet_cells ORDER BY row_id');

    const run = await room.sheetMigrationRun('A', 'Budget');

    expect(run).toMatchObject({
      outcome: 'migrated',
      kind: 'in-place',
      counts: { sheets: 2, charts: 1 },
    });
    expect(run.room).toMatch(/\S/);
    expect(rows(sql, 'SELECT document_id FROM workbook')).toEqual([{ document_id: 'A' }]);
    const tabs = rows(
      sql,
      `SELECT t.id, t.name, t.kind, json_array_length(t.data, '$.elements') AS els FROM document_tabs dt
         JOIN tabs t ON t.id = dt.tab_id ORDER BY dt.order_index`,
    );
    expect(tabs.map((t) => [t.name, t.kind, t.els])).toEqual([
      ['Budget', 'sheet', 0],
      ['Copy', 'sheet', 0],
    ]);
    expect(tabs[0]!.id).toBe('t');
    const sheets = rows(
      sql,
      'SELECT id, tab_id, title, layout, unreferenced_since FROM sheets ORDER BY title',
    );
    expect(sheets.map((s) => [s.id, s.tab_id, s.title, s.unreferenced_since])).toEqual([
      ['budgetSheet', 't', 'Budget', null],
      ['copySheet', tabs[1]!.id, 'Copy', null],
    ]);
    const budget = JSON.parse(String(sheets[0]!.layout)) as SheetLayout;
    expect(budget.setupPending).toBeUndefined();
    expect((budget.objects ?? []).map((o) => (o as SheetChart).type)).toEqual(['column']);
    // Cells keep their inputs; their formats move into styles.
    expect(rows(sql, 'SELECT row_id, col_id, input FROM sheet_cells ORDER BY row_id')).toEqual(
      cellsBefore,
    );
    expect(rows(sql, 'SELECT keys FROM sheet_styles')).toHaveLength(1);
    // The way back: every tab, sheet head and order as it was.
    const backup = rows(sql, 'SELECT part, key FROM sheet_migration_backup ORDER BY part, key');
    expect(backup.filter((b) => b.part === 'tab').map((b) => b.key)).toEqual(['t']);
    expect(backup.filter((b) => b.part === 'sheet').map((b) => b.key)).toEqual([
      'budgetSheet',
      'copySheet',
    ]);
    expect(backup.filter((b) => b.part === 'axis')).toHaveLength(4);
    const kept = rows(sql, "SELECT data FROM sheet_migration_backup WHERE part = 'tab'")[0]!;
    expect(JSON.parse(String(kept.data))).toMatchObject({
      name: 'Budget',
      kind: 'sheet',
      order_index: 0,
    });
  });

  it('drops card tables and the Controls columns nothing uses, and the Sheet tabs with no Sheet (D534)', async () => {
    const layout = emptyLayout(rand, 3, 5);
    const [c0, , c2, c3, c4] = layout.cols;
    const r0 = layout.rows[0]!;
    const table = (id: string, controls: string) => ({
      id,
      head: r0,
      cols: [{ c: c0!, field: 'title' }],
      rows: {},
      type: 'task',
      controls,
    });
    const { room, sql } = await migrationRoom(
      [
        {
          id: 't',
          name: 'Costs',
          extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet')] },
        },
        { id: 'e', name: 'Empty', extra: { kind: 'sheet', elements: [] } },
      ],
      [
        {
          id: 'costSheet',
          tabId: 't',
          title: 'Costs',
          layout: {
            ...layout,
            cardTables: [table('ct1', c2!), table('ct2', c3!), table('ct3', c4!)],
          },
          cells: [
            // A cell in one Controls column, a formula reading another: both stay; the third goes.
            { r: r0, c: c2!, i: { n: 5 } },
            {
              r: r0,
              c: c0!,
              i: { f: { t: 'SUM(@0)', r: [{ r1: r0, c1: c3!, r2: r0, c2: c3! }] } },
            },
          ],
        },
      ],
    );
    const run = await room.sheetMigrationRun('A', 'Costs');
    expect(run).toMatchObject({ outcome: 'migrated', tabsRemoved: ['e'] });
    expect(rows(sql, 'SELECT tab_id FROM document_tabs')).toEqual([{ tab_id: 't' }]);
    const head = rows(sql, 'SELECT layout FROM sheets')[0]!;
    expect(JSON.parse(String(head.layout))).not.toHaveProperty('cardTables');
    const cols = rows(sql, "SELECT ids FROM sheet_axes WHERE axis = 'c'")[0]!;
    expect(JSON.parse(String(cols.ids))).toEqual(layout.cols.filter((c) => c !== c4));
  });

  it('throws on what is not a check, rolling back: a write the room refuses', async () => {
    const layout = emptyLayout(rand, 2, 2);
    const { room, sql } = await migrationRoom(
      [
        {
          id: 't',
          name: 'Costs',
          extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet')] },
        },
      ],
      [{ id: 'costSheet', tabId: 't', title: 'Costs', layout, cells: [] }],
    );
    sql.exec(
      "CREATE TRIGGER refuse BEFORE INSERT ON workbook BEGIN SELECT RAISE(ABORT, 'refused'); END",
    );
    await expect(room.sheetMigrationRun('A', 'Costs')).rejects.toThrow('refused');
    expect(rows(sql, 'SELECT * FROM sheet_migration_backup')).toEqual([]);
  });

  it('ends every open connection once migrated, so each editor loads the document again (D532)', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const layout = emptyLayout(rand, 2, 2);
    const handle = await migrationRoom(
      [
        {
          id: 't',
          name: 'Costs',
          extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet')] },
        },
      ],
      [{ id: 'costSheet', tabId: 't', title: 'Costs', layout, cells: [] }],
    );
    const editors = [openEditor(handle), openEditor(handle)];

    expect(await handle.room.sheetMigrationRun('A', 'Costs')).toMatchObject({
      outcome: 'migrated',
    });

    for (const close of editors)
      expect(close).toHaveBeenCalledWith(DOCUMENT_MIGRATED_CLOSE, DOCUMENT_MIGRATED_REASON);
    expect(info).toHaveBeenCalledWith('[sheets-migrate] sessions.closed A count=2');
  });

  it('ends no connection when the run moves nothing', async () => {
    const handle = await migrationRoom([{ id: 'b', name: 'Board' }], []);
    const close = openEditor(handle);
    expect(await handle.room.sheetMigrationRun('A', 'Board')).toMatchObject({ outcome: 'none' });
    expect(close).not.toHaveBeenCalled();
  });

  it('sets a sheet left aside under a tab no document holds, so it expires and the shape holds (D541)', async () => {
    const shown = emptyLayout(rand, 2, 2);
    const left = emptyLayout(rand, 2, 2);
    const { room, sql } = await migrationRoom(
      [
        {
          id: 't',
          name: 'Shown',
          extra: { kind: 'sheet', elements: [sheetEl('el-s', 'shownSheet')] },
        },
      ],
      [
        { id: 'shownSheet', tabId: 't', title: 'Shown', layout: shown, cells: [] },
        {
          id: 'leftSheet',
          tabId: 't',
          title: 'Unshown',
          layout: left,
          cells: [{ r: left.rows[0]!, c: left.cols[0]!, i: { n: 9 } }],
        },
      ],
    );

    expect(await room.sheetMigrationRun('A', 'Shown')).toMatchObject({ outcome: 'migrated' });

    const sheets = rows(sql, 'SELECT id, tab_id, unreferenced_since FROM sheets ORDER BY id');
    expect(sheets[1]).toMatchObject({ id: 'shownSheet', tab_id: 't', unreferenced_since: null });
    expect(sheets[0]).toMatchObject({ id: 'leftSheet' });
    expect(sheets[0]!.tab_id).not.toBe('t');
    expect(sheets[0]!.unreferenced_since).not.toBeNull();
    expect(rows(sql, 'SELECT tab_id FROM document_tabs')).toEqual([{ tab_id: 't' }]);
    // Its cells stay until it expires; the way back puts it on its tab again.
    expect(rows(sql, "SELECT input FROM sheet_cells WHERE sheet_id = 'leftSheet'")).toHaveLength(1);
    expect(await room.sheetMigrationRestore('A')).toMatchObject({ outcome: 'restored' });
    expect(rows(sql, "SELECT tab_id FROM sheets WHERE id = 'leftSheet'")).toEqual([
      { tab_id: 't' },
    ]);
  });

  it('answers none for a spreadsheet, and for a run again: the run is idempotent', async () => {
    const layout = emptyLayout(rand, 2, 2);
    const { room, sql } = await migrationRoom(
      [
        {
          id: 't',
          name: 'Costs',
          extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet')] },
        },
      ],
      [{ id: 'costSheet', tabId: 't', title: 'Costs', layout, cells: [] }],
    );
    expect(await room.sheetMigrationRun('A', 'Costs')).toMatchObject({ outcome: 'migrated' });
    const after = rows(sql, 'SELECT * FROM sheets');
    expect(await room.sheetMigrationRun('A', 'Costs')).toMatchObject({ outcome: 'none' });
    expect(rows(sql, 'SELECT * FROM sheets')).toEqual(after);
  });

  it('fails check=edited and rolls back when the room is written to between its plan and its write', async () => {
    const layout = emptyLayout(rand, 2, 2);
    const { room, sql, kv } = await migrationRoom(
      [
        {
          id: 't',
          name: 'Costs',
          extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet')] },
        },
      ],
      [{ id: 'costSheet', tabId: 't', title: 'Costs', layout, cells: [] }],
    );
    // An edit lands while the run plans: the record reads one more write inside the transaction than when it planned.
    const read = kv.get.bind(kv);
    let asked = 0;
    vi.spyOn(kv, 'get').mockImplementation((key: string) => {
      const value = read(key) as { count: number; at: number } | undefined;
      return key === ROOM_EDITS_KEY && value && ++asked > 1
        ? { ...value, count: value.count + 1 }
        : value;
    });
    const tabsBefore = rows(sql, 'SELECT * FROM tabs');

    expect(await room.sheetMigrationRun('A', 'Costs')).toMatchObject({
      outcome: 'failed',
      reason: 'check=edited',
    });
    expect(rows(sql, 'SELECT * FROM workbook')).toEqual([]);
    expect(rows(sql, 'SELECT * FROM tabs')).toEqual(tabsBefore);
  });

  it('answers none for a document with no Sheet', async () => {
    const { room, sql } = await migrationRoom([{ id: 'b', name: 'Board' }], []);
    expect(await room.sheetMigrationRun('A', 'Board')).toMatchObject({ outcome: 'none' });
    expect(rows(sql, 'SELECT * FROM workbook')).toEqual([]);
  });

  it('rolls everything back and names the check when what it wrote does not read back', async () => {
    const layout = emptyLayout(rand, 2, 2);
    const { room, sql } = await migrationRoom(
      [
        {
          id: 't',
          name: 'Costs',
          extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet')] },
        },
      ],
      [
        {
          id: 'costSheet',
          tabId: 't',
          title: 'Costs',
          layout,
          cells: [{ r: layout.rows[0]!, c: layout.cols[0]!, i: { n: 1 } }],
        },
      ],
    );
    // A trigger standing in for a write gone wrong: the run's own update of the sheet changes a cell.
    sql.exec(`CREATE TRIGGER spoil AFTER UPDATE OF tab_id ON sheets
      BEGIN UPDATE sheet_cells SET input = '{"n":2}' WHERE sheet_id = NEW.id; END`);
    const tabsBefore = rows(sql, 'SELECT * FROM tabs');
    const run = await room.sheetMigrationRun('A', 'Costs');
    expect(run).toMatchObject({ outcome: 'failed', reason: 'check=cells' });
    expect(rows(sql, 'SELECT * FROM workbook')).toEqual([]);
    expect(rows(sql, 'SELECT * FROM sheet_migration_backup')).toEqual([]);
    expect(rows(sql, 'SELECT * FROM tabs')).toEqual(tabsBefore);
    expect(rows(sql, 'SELECT input FROM sheet_cells')).toEqual([{ input: '{"n":1}' }]);
  });

  it.each([
    ['workbook', 'AFTER INSERT ON workbook BEGIN DELETE FROM workbook; END'],
    [
      'tabs',
      `AFTER UPDATE OF tab_id ON sheets BEGIN
         UPDATE tabs SET data = json_set(data, '$.elements', json('[{"id":"x"}]')), rev = rev + 1; END`,
    ],
    [
      'layouts',
      `AFTER UPDATE OF tab_id ON sheets BEGIN
         UPDATE sheets SET layout = json_set(layout, '$.setupPending', json('true')) WHERE id = NEW.id; END`,
    ],
  ])(
    'fails the shape check %s when the document does not read back a spreadsheet',
    async (check, trigger) => {
      const layout = emptyLayout(rand, 2, 2);
      const { room, sql } = await migrationRoom(
        [
          {
            id: 't',
            name: 'Costs',
            extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet')] },
          },
        ],
        [{ id: 'costSheet', tabId: 't', title: 'Costs', layout, cells: [] }],
      );
      sql.exec(`CREATE TRIGGER spoil ${trigger}`);
      expect(await room.sheetMigrationRun('A', 'Costs')).toMatchObject({
        outcome: 'failed',
        reason: `check=${check}`,
      });
      expect(rows(sql, 'SELECT * FROM sheet_migration_backup')).toEqual([]);
    },
  );

  it('fails a sheet whose chart is not one, by name, writing nothing', async () => {
    const layout = emptyLayout(rand, 2, 2);
    const objects = Array.from({ length: 100 }, (_, i) => ({
      id: `obj${String(i).padStart(3, '0')}`,
      kind: 'chart',
      type: 'column',
      width: 400,
      height: 300,
      at: { r: layout.rows[0], c: layout.cols[0], dx: 0, dy: 0 },
    }));
    const chart = {
      id: 'el-c',
      type: 'shape',
      shape: 'bar-chart',
      x: 0,
      y: 0,
      width: 420,
      height: 280,
      chartSource: {
        sheetId: 'costSheet',
        range: { r1: layout.rows[0], c1: layout.cols[0], r2: layout.rows[1], c2: layout.cols[1] },
      },
      sheetAnchor: { x: 0, y: 0 },
    };
    const { room, sql } = await migrationRoom(
      [
        {
          id: 't',
          name: 'Costs',
          extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet'), chart] },
        },
      ],
      [{ id: 'costSheet', tabId: 't', title: 'Costs', layout: { ...layout, objects }, cells: [] }],
    );
    expect(await room.sheetMigrationRun('A', 'Costs')).toMatchObject({
      outcome: 'failed',
      reason: 'check=charts objects_over_cap sheet=costSheet',
    });
    expect(rows(sql, 'SELECT * FROM workbook')).toEqual([]);
  });
});
