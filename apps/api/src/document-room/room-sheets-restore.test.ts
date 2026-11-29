import type { DatabaseSync } from 'node:sqlite';
import { emptyLayout } from '@livedoc/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NETWORK_T0 } from '../test-room-network';
import { DOCUMENT_MIGRATED_CLOSE, DOCUMENT_MIGRATED_REASON } from '@livedoc/api-schema';
import {
  migrationRoom,
  openEditor,
  rows,
  sheetEl,
} from '../sheets-migration/test-sheet-migration-room';

// docs/specs/029-sheets/migration.md "The way back": a room puts its migrated document back from the copy its run
// kept, in one checked transaction, once (D539).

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

let n = 23;
const rand = () => (n = (n * 16807 + 11) % 2147483647) / 2147483647;

const SPREADSHEET = '5a5a5a5a-0000-4000-8000-000000000002';
const box = { id: 'n1', type: 'shape', shape: 'rectangle', x: 0, y: 0, width: 40, height: 40 };

// Everything a restore puts back, as the room holds it.
function held(sql: DatabaseSync) {
  return {
    tabs: rows(
      sql,
      `SELECT t.id, t.name, t.data, t.kind, dt.order_index, dt.folder FROM document_tabs dt
         JOIN tabs t ON t.id = dt.tab_id ORDER BY dt.order_index`,
    ),
    sheets: rows(
      sql,
      'SELECT id, tab_id, title, layout, unreferenced_since FROM sheets ORDER BY id',
    ),
    axes: rows(sql, 'SELECT sheet_id, axis, chunk, ids FROM sheet_axes ORDER BY 1, 2, 3'),
    cells: rows(
      sql,
      'SELECT sheet_id, row_id, col_id, input, format, style_id FROM sheet_cells ORDER BY 1, 2, 3',
    ),
  };
}

// A document of one Sheet tab showing two sheets, one cell formatted: migrated in place.
async function inPlace() {
  const layout = emptyLayout(rand, 3, 2);
  const second = emptyLayout(rand, 2, 2);
  const handle = await migrationRoom(
    [
      {
        id: 't',
        name: 'Budget',
        extra: {
          kind: 'sheet',
          elements: [sheetEl('el-s', 'budgetSheet'), sheetEl('el-2', 'copySheet')],
        },
      },
    ],
    [
      {
        id: 'budgetSheet',
        tabId: 't',
        title: 'Budget',
        layout: { ...layout, setupPending: true },
        cells: [{ r: layout.rows[0]!, c: layout.cols[0]!, i: { n: 1 }, f: { b: true } }],
      },
      { id: 'copySheet', tabId: 't', title: 'Copy', layout: second, cells: [] },
    ],
  );
  handle.sql.exec("UPDATE document_tabs SET folder = 'f1' WHERE tab_id = 't'");
  const before = held(handle.sql);
  const run = await handle.room.sheetMigrationRun('A', 'Budget');
  expect(run).toMatchObject({ outcome: 'migrated', kind: 'in-place' });
  return { ...handle, before };
}

// A document mixing a Sheet tab with a board holding a Sheet: split, its spreadsheet made.
async function split() {
  const cost = emptyLayout(rand, 2, 2);
  const board = emptyLayout(rand, 2, 2);
  const handle = await migrationRoom(
    [
      { id: 'b', name: 'Board', extra: { elements: [box, sheetEl('el-b', 'boardSheet')] } },
      {
        id: 't',
        name: 'Costs',
        extra: { kind: 'sheet', elements: [sheetEl('el-s', 'costSheet')] },
      },
      { id: 'n', name: 'Notes' },
    ],
    [
      {
        id: 'costSheet',
        tabId: 't',
        title: 'Costs',
        layout: cost,
        cells: [{ r: cost.rows[0]!, c: cost.cols[0]!, i: { n: 1 } }],
      },
      { id: 'boardSheet', tabId: 'b', title: 'Plan', layout: board, cells: [] },
    ],
  );
  const before = held(handle.sql);
  const asked = await handle.room.sheetMigrationRun('A', 'Mixed');
  if (asked.outcome !== 'split') throw new Error(`asked: ${asked.outcome}`);
  const { seed } = asked;
  const landed = await handle.room.sheetMigrationRun('A', 'Mixed', {
    documentId: SPREADSHEET,
    name: seed.name,
    digests: seed.digests,
    edits: seed.edits,
  });
  expect(landed).toMatchObject({ outcome: 'migrated', kind: 'split' });
  return { ...handle, before };
}

describe('a room putting its migrated document back', () => {
  it('puts a document migrated in place back as it was: tabs, folders, sheets, orders and formats', async () => {
    const { room, sql, before } = await inPlace();
    const copyTab = rows(sql, "SELECT tab_id FROM sheets WHERE id = 'copySheet'")[0]!.tab_id;

    const restored = await room.sheetMigrationRestore('A');

    expect(restored).toMatchObject({ outcome: 'restored', tabsRemoved: [copyTab] });
    expect(restored.room).toMatch(/\S/);
    expect(held(sql)).toEqual(before);
    expect(rows(sql, 'SELECT * FROM workbook')).toEqual([]);
    expect(rows(sql, 'SELECT * FROM sheet_styles')).toEqual([]);
    expect(rows(sql, 'SELECT * FROM sheet_migration_backup')).toEqual([]);
  });

  it('keeps a cell typed since in its sheet', async () => {
    const { room, sql, before } = await inPlace();
    sql.exec("UPDATE sheet_cells SET input = '{\"n\":5}' WHERE sheet_id = 'budgetSheet'");

    const restored = await room.sheetMigrationRestore('A');

    expect(restored).toMatchObject({ outcome: 'restored' });
    expect(held(sql).tabs).toEqual(before.tabs);
    expect(rows(sql, 'SELECT input FROM sheet_cells')).toEqual([{ input: '{"n":5}' }]);
  });

  it('puts a split document back: its Sheet tab and Sheet element return, the Dashboard goes', async () => {
    const { room, sql, before } = await split();
    const dashboard = rows(sql, "SELECT id FROM tabs WHERE kind = 'dashboard'")[0]!.id;

    const restored = await room.sheetMigrationRestore('A');

    expect(restored).toMatchObject({ outcome: 'restored', tabsRemoved: [dashboard] });
    // Its sheets are referenced again, so none expires.
    expect(held(sql)).toEqual(before);
    expect(rows(sql, 'SELECT * FROM tabs WHERE id = ?', String(dashboard))).toEqual([]);
  });

  it('puts a document back once: asked again it holds no copy and changes nothing (D539)', async () => {
    const { room, sql } = await inPlace();
    await room.sheetMigrationRestore('A');
    const after = held(sql);

    expect(await room.sheetMigrationRestore('A')).toMatchObject({ outcome: 'none' });
    expect(held(sql)).toEqual(after);
  });

  it('ends every open connection once put back, and none when it holds no copy (D532)', async () => {
    const handle = await inPlace();
    const close = openEditor(handle);

    expect(await handle.room.sheetMigrationRestore('A')).toMatchObject({ outcome: 'restored' });
    expect(close).toHaveBeenCalledWith(DOCUMENT_MIGRATED_CLOSE, DOCUMENT_MIGRATED_REASON);

    const later = openEditor(handle);
    expect(await handle.room.sheetMigrationRestore('A')).toMatchObject({ outcome: 'none' });
    expect(later).not.toHaveBeenCalled();
  });

  it('fails check=sheets and writes nothing when a copied sheet is no longer held', async () => {
    const { room, sql } = await inPlace();
    sql.exec("DELETE FROM sheets WHERE id = 'copySheet'");
    const after = held(sql);

    expect(await room.sheetMigrationRestore('A')).toMatchObject({
      outcome: 'failed',
      reason: 'check=sheets',
    });
    expect(held(sql)).toEqual(after);
    expect(rows(sql, 'SELECT document_id FROM workbook')).toEqual([{ document_id: 'A' }]);
  });

  it.each([
    [
      'tabs',
      "AFTER DELETE ON sheet_migration_backup WHEN OLD.part = 'tab' BEGIN " +
        'UPDATE document_tabs SET order_index = -order_index; END',
    ],
    [
      'workbook',
      "AFTER DELETE ON sheet_migration_backup WHEN OLD.part = 'tab' BEGIN " +
        "INSERT OR IGNORE INTO workbook (document_id, format, settings, created_at, updated_at) VALUES ('A', 'ods', '{}', 1, 1); END",
    ],
  ])(
    'rolls back and names check=%s when the document does not read back as it was',
    async (check, trigger) => {
      const { room, sql } = await split();
      const after = held(sql);
      const copies = rows(sql, 'SELECT * FROM sheet_migration_backup');
      sql.exec(`CREATE TRIGGER spoil ${trigger}`);

      expect(await room.sheetMigrationRestore('A')).toMatchObject({
        outcome: 'failed',
        reason: `check=${check}`,
      });
      expect(held(sql)).toEqual(after);
      expect(rows(sql, 'SELECT * FROM sheet_migration_backup')).toEqual(copies);
    },
  );
});
