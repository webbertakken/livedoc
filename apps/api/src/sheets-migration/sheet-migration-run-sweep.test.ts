import { afterEach, describe, expect, it, vi } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import type { SheetRoomRun, SheetSplitSeed } from './sheet-migration-run';
import { runSheetSplit } from './sheet-migration-split';

vi.mock('./sheet-migration-split', () => ({ runSheetSplit: vi.fn() }));
import {
  SHEET_RUN_BATCH,
  SHEET_RUN_RETRY_MS,
  sweepSheetMigrationRun,
} from './sheet-migration-run-sweep';

// docs/specs/029-sheets/migration.md "The run": off unless SHEETS_MIGRATION is `run`; then documents not run yet,
// oldest first, at most SHEET_RUN_BATCH a minute (D526), each outcome written to D1's sheet_migration_runs and
// logged; a failure named and tried again after an hour; a migrated, none or restored document never asked again.

const NOW = 1_700_000_000_000;
const migrated: SheetRoomRun = {
  room: 'room-a',
  outcome: 'migrated',
  kind: 'in-place',
  counts: { tabs: 2, sheets: 3, cells: 40, cardTables: 1, charts: 1 },
  tabsRemoved: [],
};

afterEach(() => vi.restoreAllMocks());

function setup(mode: string | undefined, answer: (id: string) => Promise<SheetRoomRun>) {
  const d1 = sqliteD1({}, { keepD1Content: true });
  const asked: { id: string; name: string }[] = [];
  const env = {
    ...d1.env,
    SHEETS_MIGRATION: mode,
    DOCUMENT_ROOM: {
      idFromName: (id: string) => id,
      get: (id: string) => ({
        sheetMigrationRun: async (_doc: string, name: string) => {
          asked.push({ id, name });
          return answer(id);
        },
      }),
    },
  } as unknown as Env;
  const add = (id: string, createdAt: number) =>
    d1.sql
      .prepare(
        'INSERT INTO documents (id, owner_id, name, saved_at, created_at) VALUES (?, ?, ?, 1, ?)',
      )
      .run(id, 'o', `Doc ${id}`, createdAt);
  const rows = () =>
    d1.sql.prepare('SELECT * FROM sheet_migration_runs ORDER BY document_id').all() as Record<
      string,
      unknown
    >[];
  return { env, asked, add, rows, sql: d1.sql };
}

const quiet = () => {
  const info = vi.spyOn(console, 'info').mockImplementation(() => {});
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  return { info, error };
};

describe('sweepSheetMigrationRun', () => {
  it.each([[undefined], ['off'], ['dry']])('asks no room while the switch is %s', async (mode) => {
    const s = setup(mode, async () => migrated);
    s.add('a', 1);
    expect(await sweepSheetMigrationRun(s.env, NOW)).toEqual({ found: 0, migrated: 0, failed: 0 });
    expect(s.asked).toEqual([]);
    expect(s.rows()).toEqual([]);
  });

  it('runs each document, oldest first, with its name, writing its outcome, counts and room', async () => {
    const { info } = quiet();
    const s = setup('run', async () => migrated);
    s.add('b', 2);
    s.add('a', 1);
    expect(await sweepSheetMigrationRun(s.env, NOW)).toEqual({ found: 2, migrated: 2, failed: 0 });
    expect(s.asked).toEqual([
      { id: 'a', name: 'Doc a' },
      { id: 'b', name: 'Doc b' },
    ]);
    expect(s.rows()[0]).toMatchObject({
      document_id: 'a',
      outcome: 'migrated',
      kind: 'in-place',
      tabs: 2,
      sheets: 3,
      cells: 40,
      card_tables: 1,
      charts: 1,
      ran_at: NOW,
      error: null,
      room_id: 'room-a',
    });
    expect(info).toHaveBeenCalledWith(
      '[sheets-migrate] a kind=in-place tabs=2 sheets=3 cells=40 room=room-a checks=passed',
    );
    // Run once: never asked again.
    expect(await sweepSheetMigrationRun(s.env, NOW + SHEET_RUN_RETRY_MS * 2)).toMatchObject({
      found: 0,
    });
  });

  it("splits a document from its room's seed and writes the spreadsheet it made", async () => {
    const { info } = quiet();
    const seed = { name: 'Doc a Sheets' } as SheetSplitSeed;
    const s = setup('run', async () => ({ outcome: 'split', seed, room: 'room-a' }));
    vi.mocked(runSheetSplit).mockResolvedValue({
      ...migrated,
      kind: 'split' as const,
      tabsRemoved: ['t'],
      spreadsheetId: 'sp-1',
    });
    s.add('a', 1);
    expect(await sweepSheetMigrationRun(s.env, NOW)).toEqual({ found: 1, migrated: 1, failed: 0 });
    expect(vi.mocked(runSheetSplit)).toHaveBeenCalledWith(
      s.env,
      { id: 'a', name: 'Doc a', ownerId: 'o', teamId: null, folderId: null },
      seed,
      NOW,
    );
    expect(s.rows()[0]).toMatchObject({
      outcome: 'migrated',
      kind: 'split',
      spreadsheet_id: 'sp-1',
    });
    expect(info).toHaveBeenCalledWith(
      '[sheets-migrate] a kind=split tabs=2 sheets=3 cells=40 room=room-a checks=passed spreadsheet=sp-1 copy=passed',
    );
  });

  it('records a document with nothing to move as none, logged, and never asks it again', async () => {
    const { info } = quiet();
    const s = setup('run', async () => ({ outcome: 'none', room: 'room-a' }));
    s.add('a', 1);
    expect(await sweepSheetMigrationRun(s.env, NOW)).toEqual({ found: 1, migrated: 0, failed: 0 });
    expect(s.rows()[0]).toMatchObject({ outcome: 'none', kind: null, room_id: 'room-a' });
    expect(info).toHaveBeenCalledWith('[sheets-migrate] none a');
    expect(await sweepSheetMigrationRun(s.env, NOW + SHEET_RUN_RETRY_MS * 2)).toMatchObject({
      found: 0,
    });
  });

  it('records a refusal and a throw as failed, named, and tries them again after an hour', async () => {
    const { error } = quiet();
    const s = setup('run', async (id) => {
      if (id === 'a') return { outcome: 'failed', reason: 'check=cells', room: 'room-a' };
      throw new TypeError('boom');
    });
    s.add('a', 1);
    s.add('b', 2);
    expect(await sweepSheetMigrationRun(s.env, NOW)).toEqual({ found: 2, migrated: 0, failed: 2 });
    expect(s.rows().map((r) => [r.document_id, r.outcome, r.error, r.room_id])).toEqual([
      ['a', 'failed', 'check=cells', 'room-a'],
      ['b', 'failed', 'TypeError', null],
    ]);
    expect(error).toHaveBeenCalledWith('[sheets-migrate] failed a check=cells');
    expect(error).toHaveBeenCalledWith(
      '[sheets-migrate] failed b TypeError',
      expect.any(TypeError),
    );
    expect(await sweepSheetMigrationRun(s.env, NOW + SHEET_RUN_RETRY_MS - 1)).toMatchObject({
      found: 0,
    });
    expect(await sweepSheetMigrationRun(s.env, NOW + SHEET_RUN_RETRY_MS + 1)).toMatchObject({
      found: 2,
    });
  });

  it(`runs at most ${SHEET_RUN_BATCH} documents a sweep, one at a time`, async () => {
    quiet();
    let open = 0;
    let most = 0;
    const s = setup('run', async () => {
      open++;
      most = Math.max(most, open);
      await new Promise((resolve) => setTimeout(resolve, 0));
      open--;
      return migrated;
    });
    for (let i = 0; i < SHEET_RUN_BATCH + 2; i++) s.add(`d${i}`, i);
    expect(await sweepSheetMigrationRun(s.env, NOW)).toMatchObject({ found: SHEET_RUN_BATCH });
    expect(most).toBe(1);
  });

  it('revokes the links scoped to a tab the run removed', async () => {
    const { info } = quiet();
    const s = setup('run', async () => ({ ...migrated, tabsRemoved: ['gone'] }));
    s.add('a', 1);
    s.sql
      .prepare(
        "INSERT INTO share_links (code, document_id, role, created_at, tab_id) VALUES ('c1', 'a', 'view', 1, 'gone')",
      )
      .run();
    await sweepSheetMigrationRun(s.env, NOW);
    expect(s.sql.prepare('SELECT code FROM share_links').all()).toEqual([]);
    expect(info).toHaveBeenCalledWith('[sheets-migrate] links.revoked a tab=gone count=1');
  });

  it('asks nothing when every document has run', async () => {
    quiet();
    const s = setup('run', async () => migrated);
    expect(await sweepSheetMigrationRun(s.env, NOW)).toEqual({ found: 0, migrated: 0, failed: 0 });
  });
});
