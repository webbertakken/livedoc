import type { DatabaseSync } from 'node:sqlite';
import { emptyLayout } from '@livedoc/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NETWORK_T0, roomNetwork, tabSeed } from '../test-room-network';
import type { SheetSplitSeed } from '../sheets-migration/sheet-migration-run';
import { SHEET_RUN_QUIET_MS } from '../sheets-migration/sheet-migration-run';
import { FLUSH_IDLE_MS } from './room-content';
import { DOCUMENT_MIGRATED_CLOSE, DOCUMENT_MIGRATED_REASON } from '@livedoc/api-schema';
import {
  migrationRoom,
  openEditor,
  rows,
  sheetEl,
} from '../sheets-migration/test-sheet-migration-room';
import { noteRoomEdit } from './room-edits';

// docs/specs/029-sheets/migration.md "Split": the room is asked twice. First for its sheets as the spreadsheet takes
// them, writing nothing; then, once the spreadsheet holds them, to carry its own half out in one checked transaction.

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

let n = 11;
const rand = () => (n = (n * 16807 + 11) % 2147483647) / 2147483647;

const box = { id: 'n1', type: 'shape', shape: 'rectangle', x: 0, y: 0, width: 40, height: 40 };

const SPREADSHEET = '5a5a5a5a-0000-4000-8000-000000000001';

// A document mixing a Sheet tab with a board holding a Sheet of its own: split.
async function mixed() {
  const cost = emptyLayout(rand, 3, 2);
  const board = emptyLayout(rand, 2, 2);
  const net = roomNetwork(['A']);
  const handle = net.room('A');
  const made = await handle.room.create('A', {
    ...tabSeed([
      { id: 'b', name: 'Board', extra: { elements: [box, sheetEl('el-b', 'boardSheet')] } },
      {
        id: 't',
        name: 'Costs',
        extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet')] },
      },
      { id: 'n', name: 'Notes' },
    ]),
    sheets: [
      {
        id: 'costSheet',
        tabId: 't',
        title: 'Costs',
        layout: cost,
        cells: [
          { r: cost.rows[0]!, c: cost.cols[0]!, i: { n: 1 }, f: { b: true } },
          {
            r: cost.rows[1]!,
            c: cost.cols[0]!,
            i: {
              f: {
                t: 'SUM(@0)',
                r: [{ r1: cost.rows[0]!, c1: cost.cols[0]!, r2: cost.rows[0]!, c2: cost.cols[0]! }],
              },
            },
          },
        ],
      },
      {
        id: 'boardSheet',
        tabId: 'b',
        title: 'Plan',
        layout: board,
        cells: [{ r: board.rows[0]!, c: board.cols[0]!, i: { s: 'x' } }],
      },
    ],
  } as never);
  expect(made).toMatchObject({ ok: true });
  vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1);
  await handle.room.alarm();
  // Past the quiet window (D538): the create was the last write.
  vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1 + SHEET_RUN_QUIET_MS);
  return handle;
}

// A document whose Dashboard shows a Sheet tab, a figure and a chart of its sheets, and whose form answers into one.
async function pointed() {
  const cost = emptyLayout(rand, 3, 2);
  const chart = {
    id: 'el-chart',
    type: 'shape',
    shape: 'bar-chart',
    x: 0,
    y: 0,
    width: 300,
    height: 200,
    chartSource: {
      sheetId: 'costSheet',
      range: { r1: cost.rows[0], c1: cost.cols[0], r2: cost.rows[2], c2: cost.cols[1] },
    },
  };
  const slots = [
    { id: 's-tab', span: 4, content: { type: 'tab', tabId: 't', of: 'sheet' } },
    {
      id: 's-fig',
      span: 4,
      content: {
        type: 'sheet-metric',
        metric: 'figure',
        sheetId: 'costSheet',
        cell: { r: cost.rows[0], c: cost.cols[0] },
      },
    },
    { id: 's-chart', span: 4, content: { type: 'element', elementId: 'el-chart' } },
  ];
  const net = roomNetwork(['A']);
  const handle = net.room('A');
  const made = await handle.room.create('A', {
    ...tabSeed([
      {
        id: 'd',
        name: 'Overview',
        extra: {
          kind: 'dashboard',
          opensIn: 'plan',
          elements: [chart],
          dashboard: { rows: [{ id: 'row', height: 320, slots }] },
        },
      },
      {
        id: 'f',
        name: 'Signup',
        extra: {
          kind: 'form',
          elements: [],
          form: {
            title: 'Signup',
            sections: [{ id: 'sec', questions: [] }],
            sheet: { tabId: 't', sheetId: 'costSheet' },
          },
        },
      },
      {
        id: 't',
        name: 'Costs',
        extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet')] },
      },
    ]),
    sheets: [{ id: 'costSheet', tabId: 't', title: 'Costs', layout: cost, cells: [] }],
  });
  expect(made).toMatchObject({ ok: true });
  vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1);
  await handle.room.alarm();
  // Past the quiet window (D538): the create was the last write.
  vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1 + SHEET_RUN_QUIET_MS);
  return handle;
}

const tabData = (sql: DatabaseSync, id: string) =>
  JSON.parse(String(rows(sql, `SELECT data FROM tabs WHERE id = '${id}'`)[0]!.data)) as {
    elements: { id: string }[];
    dashboard?: { rows: { slots: { id: string; content: unknown }[] }[] };
    form?: { sheet: unknown };
  };

async function seedOf(room: Awaited<ReturnType<typeof mixed>>['room']): Promise<SheetSplitSeed> {
  const asked = await room.sheetMigrationRun('A', 'Mixed');
  if (asked.outcome !== 'split') throw new Error(`asked: ${asked.outcome}`);
  return asked.seed;
}

const tabsInOrder = (sql: DatabaseSync) =>
  rows(
    sql,
    `SELECT t.id, t.name, t.kind, t.data FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
      ORDER BY dt.order_index`,
  );

describe('a room splitting its document', () => {
  it('ends every open connection once its half lands, and none on the first ask (D532)', async () => {
    const handle = await mixed();
    const close = openEditor(handle);
    const seed = await seedOf(handle.room);
    expect(close).not.toHaveBeenCalled();

    const run = await handle.room.sheetMigrationRun('A', 'Mixed', {
      documentId: SPREADSHEET,
      name: seed.name,
      digests: seed.digests,
      edits: seed.edits,
    });

    expect(run).toMatchObject({ outcome: 'migrated', kind: 'split' });
    expect(close).toHaveBeenCalledWith(DOCUMENT_MIGRATED_CLOSE, DOCUMENT_MIGRATED_REASON);
  });

  it('puts the Dashboard "Sheets" after the board a Sheet sat on when no Sheet tab goes (D542)', async () => {
    const plan = emptyLayout(rand, 2, 2);
    const handle = await migrationRoom(
      [
        { id: 'n', name: 'Notes' },
        { id: 'b', name: 'Board', extra: { elements: [box, sheetEl('el-b', 'boardSheet')] } },
        { id: 'z', name: 'Later' },
      ],
      [{ id: 'boardSheet', tabId: 'b', title: 'Plan', layout: plan, cells: [] }],
    );
    const seed = await seedOf(handle.room);

    const run = await handle.room.sheetMigrationRun('A', 'Mixed', {
      documentId: SPREADSHEET,
      name: seed.name,
      digests: seed.digests,
      edits: seed.edits,
    });

    expect(run).toMatchObject({ outcome: 'migrated', kind: 'split', tabsRemoved: [] });
    expect(tabsInOrder(handle.sql).map((t) => [t.name, t.kind])).toEqual([
      ['Notes', null],
      ['Board', null],
      ['Sheets', 'dashboard'],
      ['Later', null],
    ]);
    expect(tabData(handle.sql, 'b').elements.map((e) => e.id)).toEqual(['n1']);
  });

  it('answers its sheets as the spreadsheet takes them on the first ask, writing nothing', async () => {
    const { room, sql } = await mixed();
    const before = rows(sql, 'SELECT * FROM tabs');

    const seed = await seedOf(room);

    expect(seed.name).toBe('Mixed Sheets');
    expect(seed.sheets.map((s) => [s.id, s.title])).toEqual([
      ['boardSheet', 'Plan'],
      ['costSheet', 'Costs'],
    ]);
    // Every sheet on a tab of its own in the spreadsheet, its cells whole: inputs, formats, formulas.
    expect(seed.tabs.map((t) => [t.name, t.kind, t.elements])).toEqual([
      ['Plan', 'sheet', []],
      ['Costs', 'sheet', []],
    ]);
    expect(seed.sheets.map((s) => s.tabId)).toEqual(seed.tabs.map((t) => t.id));
    const cost = seed.sheets.find((s) => s.id === 'costSheet')!;
    expect(cost.cells).toHaveLength(2);
    expect(cost.cells).toContainEqual(expect.objectContaining({ i: { n: 1 }, f: { b: true } }));
    expect(seed.workbook).toMatchObject({
      settings: { locale: 'en-GB', timeZone: 'UTC', cardsDocument: 'A' },
    });
    expect(Object.keys(seed.digests).sort()).toEqual(['boardSheet', 'costSheet']);
    expect(seed.digests.costSheet).toMatch(/^2:/);
    expect(rows(sql, 'SELECT * FROM tabs')).toEqual(before);
    expect(rows(sql, 'SELECT * FROM sheet_migration_backup')).toEqual([]);
  });

  it('lands its half once the spreadsheet holds the sheets: a Dashboard where the Sheet tab was', async () => {
    const { room, sql } = await mixed();
    const seed = await seedOf(room);

    const run = await room.sheetMigrationRun('A', 'Mixed', {
      documentId: SPREADSHEET,
      name: seed.name,
      digests: seed.digests,
      edits: seed.edits,
    });

    expect(run).toMatchObject({
      outcome: 'migrated',
      kind: 'split',
      spreadsheetId: SPREADSHEET,
      tabsRemoved: ['t'],
      counts: { sheets: 2 },
    });
    const tabs = tabsInOrder(sql);
    expect(tabs.map((t) => [t.name, t.kind])).toEqual([
      ['Board', null],
      ['Costs', 'dashboard'],
      ['Notes', null],
    ]);
    const dashboard = JSON.parse(String(tabs[1]!.data)) as { dashboard: unknown };
    expect(tabs[1]!.id).not.toBe('t');
    expect(JSON.stringify(dashboard.dashboard)).toContain(
      `{"type":"spreadsheet","documentId":"${SPREADSHEET}"}`,
    );
    // The board keeps everything but its Sheet.
    const board = JSON.parse(String(tabs[0]!.data)) as { elements: { id: string }[] };
    expect(board.elements.map((e) => e.id)).toEqual(['n1']);
    // The document's sheets stay, no longer referenced: left to expire, cells untouched.
    const sheets = rows(sql, 'SELECT id, unreferenced_since FROM sheets ORDER BY id');
    expect(sheets.map((s) => [s.id, s.unreferenced_since !== null])).toEqual([
      ['boardSheet', true],
      ['costSheet', true],
    ]);
    expect(rows(sql, 'SELECT * FROM sheet_cells')).toHaveLength(3);
    expect(rows(sql, 'SELECT * FROM workbook')).toEqual([]);
    // The way back: the tabs as they were.
    const kept = rows(
      sql,
      "SELECT key FROM sheet_migration_backup WHERE part = 'tab' ORDER BY key",
    );
    expect(kept.map((k) => k.key)).toEqual(['b', 'n', 't']);
    // Asked again, nothing is left to move.
    expect(await room.sheetMigrationRun('A', 'Mixed')).toMatchObject({ outcome: 'none' });
  });

  it('fails check=cells and writes nothing when a sheet changed between the two asks', async () => {
    const { room, sql } = await mixed();
    const seed = await seedOf(room);
    sql.exec(`UPDATE sheet_cells SET input = '{"n":5}' WHERE sheet_id = 'boardSheet'`);
    const before = rows(sql, 'SELECT * FROM tabs');

    const run = await room.sheetMigrationRun('A', 'Mixed', {
      documentId: SPREADSHEET,
      name: seed.name,
      digests: seed.digests,
      edits: seed.edits,
    });

    expect(run).toMatchObject({ outcome: 'failed', reason: 'check=cells' });
    expect(rows(sql, 'SELECT * FROM tabs')).toEqual(before);
    expect(rows(sql, 'SELECT * FROM sheet_migration_backup')).toEqual([]);
  });

  it('fails check=plan when the sheets to move are no longer the ones the spreadsheet holds', async () => {
    const { room, sql } = await mixed();
    const seed = await seedOf(room);
    const before = rows(sql, 'SELECT * FROM tabs');

    const run = await room.sheetMigrationRun('A', 'Mixed', {
      documentId: SPREADSHEET,
      name: seed.name,
      digests: { costSheet: seed.digests.costSheet! },
      edits: seed.edits,
    });

    expect(run).toMatchObject({ outcome: 'failed', reason: 'check=plan' });
    expect(rows(sql, 'SELECT * FROM tabs')).toEqual(before);
  });

  it('rolls back and names check=tabs when a Sheet is still there once written', async () => {
    const { room, sql } = await mixed();
    const seed = await seedOf(room);
    // A trigger standing in for a write gone wrong: the tab order's write puts a Sheet back on the board.
    sql.exec(`CREATE TRIGGER spoil AFTER UPDATE OF order_index ON document_tabs WHEN NEW.tab_id = 'n' BEGIN
      UPDATE tabs SET data = json_set(data, '$.elements[#]', json('{"id":"z","type":"shape","shape":"plan-sheet",
        "planSheet":{"sheetId":"boardSheet"}}')), rev = rev + 1 WHERE id = 'b'; END`);
    const before = rows(sql, 'SELECT * FROM tabs');

    const run = await room.sheetMigrationRun('A', 'Mixed', {
      documentId: SPREADSHEET,
      name: seed.name,
      digests: seed.digests,
      edits: seed.edits,
    });

    expect(run).toMatchObject({ outcome: 'failed', reason: 'check=tabs' });
    expect(rows(sql, 'SELECT * FROM tabs')).toEqual(before);
    expect(rows(sql, 'SELECT * FROM sheet_migration_backup')).toEqual([]);
  });

  it('re-points the Dashboard and the form at the spreadsheet, which keeps the form connection', async () => {
    const { room, sql } = await pointed();
    const asked = await room.sheetMigrationRun('A', 'Mixed');
    if (asked.outcome !== 'split') throw new Error(asked.outcome);
    expect(asked.seed.workbook.forms).toEqual([
      { documentId: 'A', tabId: 'f', sheetId: 'costSheet' },
    ]);

    const run = await room.sheetMigrationRun('A', 'Mixed', {
      documentId: SPREADSHEET,
      name: asked.seed.name,
      digests: asked.seed.digests,
      edits: asked.seed.edits,
    });

    expect(run).toMatchObject({ outcome: 'migrated', kind: 'split' });
    const d = tabData(sql, 'd');
    const slots = d.dashboard!.rows[0]!.slots.map((s) => s.content);
    expect(slots[0]).toEqual({ type: 'spreadsheet', documentId: SPREADSHEET });
    expect(slots[1]).toMatchObject({
      type: 'sheet-metric',
      documentId: SPREADSHEET,
      sheetId: 'costSheet',
    });
    expect(slots[2]).toMatchObject({
      type: 'sheet-chart',
      documentId: SPREADSHEET,
      sheetId: 'costSheet',
      chartType: 'column',
    });
    expect(d.elements).toEqual([]);
    expect(tabData(sql, 'f').form!.sheet).toEqual({
      documentId: SPREADSHEET,
      sheetId: 'costSheet',
    });
  });

  it('rolls back and names check=repoint when a form still names a moved sheet once written', async () => {
    const { room, sql } = await pointed();
    const asked = await room.sheetMigrationRun('A', 'Mixed');
    if (asked.outcome !== 'split') throw new Error(asked.outcome);
    // A trigger standing in for a write gone wrong: the tab order's write puts the form's old sheet back.
    sql.exec(`CREATE TRIGGER spoil AFTER UPDATE OF order_index ON document_tabs WHEN NEW.tab_id = 'd' BEGIN
      UPDATE tabs SET data = json_set(data, '$.form.sheet', json('{"tabId":"t","sheetId":"costSheet"}')),
        rev = rev + 1 WHERE id = 'f'; END`);
    const before = rows(sql, 'SELECT * FROM tabs');

    const run = await room.sheetMigrationRun('A', 'Mixed', {
      documentId: SPREADSHEET,
      name: asked.seed.name,
      digests: asked.seed.digests,
      edits: asked.seed.edits,
    });

    expect(run).toMatchObject({ outcome: 'failed', reason: 'check=repoint' });
    expect(rows(sql, 'SELECT * FROM tabs')).toEqual(before);
  });

  it('answers busy while the room was written to within the quiet window, writing nothing (D538)', async () => {
    const { room, sql } = await mixed();
    // The create wrote a moment ago.
    vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1 + SHEET_RUN_QUIET_MS - 2 * FLUSH_IDLE_MS);

    expect(await room.sheetMigrationRun('A', 'Mixed')).toMatchObject({
      outcome: 'failed',
      reason: 'busy',
    });
    expect(rows(sql, 'SELECT * FROM sheet_migration_backup')).toEqual([]);
  });

  it('fails check=edited and writes nothing when the room is written to between the two asks', async () => {
    const { room, sql, kv } = await mixed();
    const seed = await seedOf(room);
    // An edit while the spreadsheet is made.
    noteRoomEdit({ get: (k) => kv.get(k) as never, put: (k, v) => kv.set(k, v) }, Date.now());
    const before = rows(sql, 'SELECT * FROM tabs');

    const run = await room.sheetMigrationRun('A', 'Mixed', {
      documentId: SPREADSHEET,
      name: seed.name,
      digests: seed.digests,
      edits: seed.edits,
    });

    expect(run).toMatchObject({ outcome: 'failed', reason: 'check=edited' });
    expect(rows(sql, 'SELECT * FROM tabs')).toEqual(before);
    expect(rows(sql, 'SELECT * FROM sheet_migration_backup')).toEqual([]);
  });

  it('answers each moved sheet digest as the spreadsheet room reads them back', async () => {
    const { room } = await mixed();
    const seed = await seedOf(room);
    expect(await room.sheetCellsDigests('A', ['costSheet', 'boardSheet'])).toEqual(seed.digests);
  });
});
