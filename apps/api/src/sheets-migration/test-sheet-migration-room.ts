// Rooms holding Plan Sheets for the Sheets migration's room tests (docs/specs/029-sheets/migration.md): a document
// made in a room, flushed, and past the quiet window (D538), so the create was its last write.
import type { DatabaseSync } from 'node:sqlite';
import { expect, vi, type Mock } from 'vitest';
import { FLUSH_IDLE_MS } from '../document-room/room-content';
import { NETWORK_T0, roomNetwork, tabSeed } from '../test-room-network';
import { SHEET_RUN_QUIET_MS } from './sheet-migration-run';

/** A Plan Sheet element showing `sheetId`. */
export const sheetEl = (id: string, sheetId: string) => ({
  id,
  type: 'shape',
  shape: 'plan-sheet',
  x: 0,
  y: 0,
  width: 400,
  height: 300,
  planSheet: { sheetId },
});

export type Rows = Record<string, unknown>[];

/** The rows a query reads from the room's own SQL. */
export const rows = (sql: DatabaseSync, q: string, ...args: string[]) =>
  sql.prepare(q).all(...args) as Rows;

/** Room `A` holding `tabs` and `sheets`, quiet since its create. */
export async function migrationRoom(tabs: Parameters<typeof tabSeed>[0], sheets: unknown[]) {
  const net = roomNetwork(['A']);
  const handle = net.room('A');
  const made = await handle.room.create('A', { ...tabSeed(tabs), sheets } as never);
  expect(made).toMatchObject({ ok: true });
  vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1);
  await handle.room.alarm();
  vi.setSystemTime(NETWORK_T0 + FLUSH_IDLE_MS + 1 + SHEET_RUN_QUIET_MS);
  return handle;
}

/** An editor's socket open on the room: what the room closed it with, if it did. */
export function openEditor(handle: { sockets: WebSocket[] }): Mock {
  const close = vi.fn();
  const ws = { close, send: vi.fn(), deserializeAttachment: () => null } as unknown as WebSocket;
  handle.sockets.push(ws);
  return close;
}
