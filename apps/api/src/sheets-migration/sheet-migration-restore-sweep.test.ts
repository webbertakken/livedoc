import { afterEach, describe, expect, it, vi } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import { SHEET_MIGRATION_BACKUP_MS } from './sheet-migration-backup';
import type { SheetRoomRestore } from './sheet-migration-restore';
import {
  SHEET_RESTORE_RETRY_MS,
  sweepSheetMigrationRestore,
} from './sheet-migration-restore-sweep';
import { SHEET_RUN_BATCH } from './sheet-migration-run-sweep';

// docs/specs/029-sheets/migration.md "The way back": off unless SHEETS_MIGRATION is `restore`; then documents
// recorded migrated in the last 30 days, not restored and not tried in the last hour, at most SHEET_RUN_BATCH a
// minute, are put back by their rooms; a split's spreadsheet goes to the Trash; each recorded `restored`, a failure
// kept migrated with its reason and tried again after an hour.

const NOW = 1_700_000_000_000;
const restored: SheetRoomRestore = { room: 'room-a', outcome: 'restored', tabsRemoved: [] };

afterEach(() => vi.restoreAllMocks());

const quiet = () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  return { info, error };
};

function setup(mode: string | undefined, answer: (id: string) => Promise<SheetRoomRestore>) {
  const d1 = sqliteD1({}, { keepD1Content: true });
  const asked: string[] = [];
  const env = {
    ...d1.env,
    SHEETS_MIGRATION: mode,
    DOCUMENT_ROOM: {
      idFromName: (id: string) => id,
      get: (id: string) => ({
        sheetMigrationRestore: async () => {
          asked.push(id);
          return answer(id);
        },
      }),
    },
  } as unknown as Env;
  const doc = (id: string) =>
    d1.sql
      .prepare(
        'INSERT INTO documents (id, owner_id, name, saved_at, created_at) VALUES (?, ?, ?, 1, 1)',
      )
      .run(id, 'o', `Doc ${id}`);
  const ran = (
    id: string,
    ranAt: number,
    extra: { outcome?: string; kind?: string; spreadsheet?: string; triedAt?: number } = {},
  ) => {
    doc(id);
    d1.sql
      .prepare(
        `INSERT INTO sheet_migration_runs (document_id, outcome, kind, spreadsheet_id, ran_at, restore_tried_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        extra.outcome ?? 'migrated',
        extra.kind ?? 'in-place',
        extra.spreadsheet ?? null,
        ranAt,
        extra.triedAt ?? null,
      );
  };
  const row = (id: string) =>
    d1.sql.prepare('SELECT * FROM sheet_migration_runs WHERE document_id = ?').get(id) as Record<
      string,
      unknown
    >;
  return { env, asked, doc, ran, row, sql: d1.sql };
}

describe('sweepSheetMigrationRestore', () => {
  it.each([[undefined], ['dry'], ['run']])('asks no room while the switch is %s', async (mode) => {
    const s = setup(mode, async () => restored);
    s.ran('a', NOW - 1);
    expect(await sweepSheetMigrationRestore(s.env, NOW)).toEqual({
      found: 0,
      restored: 0,
      failed: 0,
    });
    expect(s.asked).toEqual([]);
  });

  it('puts back each document migrated in the last 30 days, oldest run first, recording it restored', async () => {
    const { info } = quiet();
    const s = setup('restore', async () => restored);
    s.ran('b', NOW - 2_000);
    s.ran('a', NOW - 3_000);
    s.ran('old', NOW - SHEET_MIGRATION_BACKUP_MS - 1);
    s.ran('none', NOW - 1_000, { outcome: 'none' });
    s.ran('failed', NOW - 1_000, { outcome: 'failed' });

    expect(await sweepSheetMigrationRestore(s.env, NOW)).toEqual({
      found: 2,
      restored: 2,
      failed: 0,
    });
    expect(s.asked).toEqual(['a', 'b']);
    expect(s.row('a')).toMatchObject({
      outcome: 'restored',
      ran_at: NOW - 3_000,
      restore_error: null,
      restore_tried_at: NOW,
    });
    expect(s.row('old')).toMatchObject({ outcome: 'migrated' });
    expect(info).toHaveBeenCalledWith('[sheets-migrate] restored a');
    expect(info).toHaveBeenCalledWith('[sheets-migrate] restore sweep found=2 restored=2 failed=0');
    // Restored once: never asked again.
    expect(await sweepSheetMigrationRestore(s.env, NOW + 1)).toMatchObject({ found: 0 });
  });

  it('asks at most SHEET_RUN_BATCH documents a minute', async () => {
    quiet();
    const s = setup('restore', async () => restored);
    for (let i = 0; i < SHEET_RUN_BATCH + 2; i++) s.ran(`d${i}`, NOW - 100 + i);
    expect(await sweepSheetMigrationRestore(s.env, NOW)).toMatchObject({ found: SHEET_RUN_BATCH });
  });

  it("sends a split's spreadsheet to the Trash and revokes the links of the tabs that went", async () => {
    quiet();
    const s = setup('restore', async () => ({ ...restored, tabsRemoved: ['dash'] }));
    s.ran('a', NOW - 1_000, { kind: 'split', spreadsheet: 'sheets-a' });
    s.doc('sheets-a');
    s.sql
      .prepare(
        `INSERT INTO share_links (code, document_id, role, created_at, tab_id)
         VALUES ('c1', 'a', 'view', 1, 'dash'), ('c2', 'a', 'view', 1, NULL)`,
      )
      .run();

    expect(await sweepSheetMigrationRestore(s.env, NOW)).toMatchObject({ restored: 1 });
    const trashed = s.sql.prepare("SELECT trashed_at FROM documents WHERE id = 'sheets-a'").get();
    expect(trashed).toEqual({ trashed_at: NOW });
    const links = s.sql.prepare('SELECT code FROM share_links ORDER BY code').all();
    expect(links).toEqual([{ code: 'c2' }]);
  });

  it('records restored a room holding no copy, as only a restore removes one in its 30 days (D539)', async () => {
    const { info } = quiet();
    const s = setup('restore', async () => ({ outcome: 'none', room: 'room-a' }));
    s.ran('a', NOW - 1_000, { kind: 'split', spreadsheet: 'sheets-a' });
    s.doc('sheets-a');

    expect(await sweepSheetMigrationRestore(s.env, NOW)).toMatchObject({ restored: 1 });
    expect(s.row('a')).toMatchObject({ outcome: 'restored' });
    expect(info).toHaveBeenCalledWith('[sheets-migrate] restored a copy=none');
    const trashed = s.sql.prepare("SELECT trashed_at FROM documents WHERE id = 'sheets-a'").get();
    expect(trashed).toEqual({ trashed_at: NOW });
  });

  it('keeps a failed restore migrated with its reason, and tries it again only after an hour', async () => {
    const { error } = quiet();
    const s = setup('restore', async (id) =>
      id === 'a'
        ? { outcome: 'failed', reason: 'check=sheets', room: 'room-a' }
        : Promise.reject(new TypeError('boom')),
    );
    s.ran('a', NOW - 2_000);
    s.ran('b', NOW - 1_000, { kind: 'split', spreadsheet: 'sheets-b' });
    s.doc('sheets-b');

    expect(await sweepSheetMigrationRestore(s.env, NOW)).toEqual({
      found: 2,
      restored: 0,
      failed: 2,
    });
    expect(s.row('a')).toMatchObject({
      outcome: 'migrated',
      restore_error: 'check=sheets',
      restore_tried_at: NOW,
    });
    expect(s.row('b')).toMatchObject({ outcome: 'migrated', restore_error: 'TypeError' });
    expect(error).toHaveBeenCalledWith('[sheets-migrate] restore.failed a check=sheets');
    // A failed split's spreadsheet stays where it is: the document still links it.
    const kept = s.sql.prepare("SELECT trashed_at FROM documents WHERE id = 'sheets-b'").get();
    expect(kept).toEqual({ trashed_at: null });
    expect(await sweepSheetMigrationRestore(s.env, NOW + SHEET_RESTORE_RETRY_MS)).toMatchObject({
      found: 0,
    });
    expect(await sweepSheetMigrationRestore(s.env, NOW + SHEET_RESTORE_RETRY_MS + 1)).toMatchObject(
      { found: 2 },
    );
  });
});
