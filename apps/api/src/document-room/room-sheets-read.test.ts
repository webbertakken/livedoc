import type { DatabaseSync } from 'node:sqlite';
import { emptyLayout } from '@livedoc/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NETWORK_T0, roomNetwork, tabSeed } from '../test-room-network';
import { CONTENT_MOVE_KEY } from './content-move';
import { FLUSH_IDLE_MS } from './room-content';

// docs/specs/029-sheets/migration.md "How it runs": the Sheets migration's dry run plans a room's document through the
// read-only view the summaries' refresh reads by, so the room's storage is left as it was, and names the room, so its
// writes are read apart from other rooms' ("Nothing written, room by room").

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

function dump(sql: DatabaseSync): string {
  const tables = sql
    .prepare("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as { name: string; sql: string | null }[];
  return JSON.stringify(
    tables.map((t) => [
      t.name,
      t.sql,
      t.sql?.startsWith('CREATE TABLE') ? sql.prepare(`SELECT * FROM "${t.name}"`).all() : null,
    ]),
  );
}

let n = 7;
const layout = emptyLayout(() => (n = (n * 16807 + 11) % 2147483647) / 2147483647, 4, 3);

const SHEET_ELEMENT = {
  id: 'el-s',
  type: 'shape',
  shape: 'plan-sheet',
  x: 0,
  y: 0,
  width: 400,
  height: 300,
  planSheet: { sheetId: 'budgetSheet' },
};

async function quietRoom() {
  const net = roomNetwork(['A']);
  const handle = net.room('A');
  const made = await handle.room.create('A', {
    ...tabSeed([{ id: 't', name: 'Budget', extra: { kind: 'sheet', elements: [SHEET_ELEMENT] } }]),
    sheets: [
      {
        id: 'budgetSheet',
        tabId: 't',
        title: 'Budget',
        layout,
        cells: [{ r: layout.rows[0]!, c: layout.cols[0]!, i: { n: 1 } }],
      },
    ],
  });
  expect(made).toMatchObject({ ok: true });
  vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1);
  await handle.room.alarm();
  await handle.room.alarm();
  return handle;
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('a room read for the Sheets migration’s dry run', () => {
  it('plans its Sheet tabs, naming the room and leaving a woken quiet room’s storage as it was', async () => {
    const { sql, kv, wake, storageWrites, alarms } = await quietRoom();
    const before = { rows: dump(sql), kv: JSON.stringify([...kv]), alarm: alarms() };
    const writes = storageWrites();
    const room = wake();
    await settled();
    const dry = await room.sheetMigrationDry('A', 'Budget');
    await settled();
    expect(dry).toMatchObject({
      kind: 'in-place',
      counts: { tabs: 1, sheets: 1, cells: 1, cardTables: 0, charts: 0 },
    });
    expect(dry.room).toMatch(/\S/);
    expect(storageWrites()).toBe(writes);
    expect({ rows: dump(sql), kv: JSON.stringify([...kv]), alarm: alarms() }).toEqual(before);
  });

  it('plans a room whose schema predates the workbook and the sheets’ axes from what it holds', async () => {
    const { sql, wake, storageWrites } = await quietRoom();
    const fresh = await wake().sheetMigrationDry('A', 'Budget');
    sql.exec('DROP TABLE workbook');
    sql.exec('DROP TABLE sheet_axes');
    sql.exec('UPDATE _document_schema SET version = version - 1');
    const rows = dump(sql);
    const writes = storageWrites();
    const room = wake();
    await settled();
    expect(await room.sheetMigrationDry('A', 'Budget')).toEqual(fresh);
    expect(storageWrites()).toBe(writes);
    expect(dump(sql)).toBe(rows);
  });

  it('refuses a room whose content has not moved, moving nothing', async () => {
    const { sql, kv, wake, storageWrites } = await quietRoom();
    kv.delete(CONTENT_MOVE_KEY);
    const rows = dump(sql);
    const writes = storageWrites();
    const room = wake();
    await settled();
    await expect(room.sheetMigrationDry('A', 'Budget')).rejects.toMatchObject({
      name: 'RoomNotReadyError',
    });
    expect(storageWrites()).toBe(writes);
    expect(dump(sql)).toBe(rows);
  });
});
