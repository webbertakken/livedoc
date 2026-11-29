import { emptyLayout, WorkbookRecord } from '@livedoc/sheets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listSheets } from '../db';
import { handleDocuments } from '../routes/documents';
import { asUser } from '../routes/placement-test-support';
import { makeTestRouteContext } from '../routes/test-route-context';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import type { SheetRoomRun, SheetSplitSeed, SplitSpreadsheet } from './sheet-migration-run';
import { cellsDigests } from './sheet-migration-reads';
import { makeKeyedSpreadsheet } from '../linked-spreadsheets/spreadsheet-maker';
import { runSheetSplit, SPLIT_KEY_TAB, type SplitDocument } from './sheet-migration-split';

// docs/specs/029-sheets/migration.md "Split", "Share links": the spreadsheet made from the room's seed as the owner,
// read back by its own room, the document's half landed, links twinned; anything failing after the make sends the
// spreadsheet to the Trash.

const NOW = 1_700_000_000_000;
const OWNER = 'user_alice';
let n = 5;
const rand = () => (n = (n * 16807 + 11) % 2147483647) / 2147483647;

let db: SqliteD1;
let info: ReturnType<typeof vi.spyOn>;
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  db = sqliteD1();
  info = vi.spyOn(console, 'info').mockImplementation(() => {});
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

// The source document, a Sheet tab among others, made as its owner makes one.
async function source(): Promise<SplitDocument> {
  const layout = emptyLayout(rand, 3, 2);
  const res = await handleDocuments(
    makeTestRouteContext('POST', '/api/documents', {
      env: db.env,
      ...asUser(OWNER),
      body: {
        id: 'src',
        name: 'Mixed',
        tabs: [
          { id: 't', name: 'Costs', kind: 'sheet', elements: [] },
          { id: 'b', name: 'Board', elements: [] },
        ],
        sheets: [
          {
            id: 'costSheet',
            tabId: 't',
            title: 'Costs',
            layout,
            cells: [
              { r: layout.rows[0], c: layout.cols[0], i: { n: 1 }, f: { b: true } },
              { r: layout.rows[1], c: layout.cols[1], i: { s: 'two' } },
            ],
          },
        ],
      },
    }),
  );
  expect(res.status).toBe(201);
  return { id: 'src', name: 'Mixed', ownerId: OWNER, teamId: null, folderId: null };
}

// The room's seed, as sheet-migration-split-room.ts reads it: the sheet on a new sheet tab, its id and cells kept.
async function seedOf(): Promise<SheetSplitSeed> {
  const [sheet] = await listSheets(db.env, 'src', { ids: ['costSheet'] });
  return {
    name: 'Mixed Sheets',
    workbook: (() => {
      const made = WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' });
      return { ...made, settings: { ...made.settings, cardsDocument: 'src' } };
    })(),
    tabs: [{ id: 'nt', name: 'Costs', kind: 'sheet', elements: [] }],
    sheets: [
      { id: 'costSheet', tabId: 'nt', title: 'Costs', layout: sheet!.layout, cells: sheet!.cells },
    ],
    digests: await cellsDigests(db.env, 'src', ['costSheet']),
    edits: 3,
  };
}

const ownerContext = async () =>
  makeTestRouteContext('POST', '/api/documents', { env: db.env, ...asUser(OWNER) });

const landed = (spreadsheetId: string): SheetRoomRun => ({
  room: 'room-src',
  outcome: 'migrated',
  kind: 'split',
  counts: { tabs: 1, sheets: 1, cells: 2, cardTables: 0, charts: 0 },
  tabsRemoved: ['t'],
  spreadsheetId,
});

// The env with the document's room answering its landing as the test says; every other room call as the rooms do.
function envLanding(answer: (spreadsheet: SplitSpreadsheet) => Promise<SheetRoomRun>) {
  const asked: SplitSpreadsheet[] = [];
  const base = db.env.DOCUMENT_ROOM;
  const env = {
    ...db.env,
    DOCUMENT_ROOM: {
      idFromName: (name: string) => base.idFromName(name),
      get: (id: DurableObjectId) => {
        const room = base.get(id) as unknown as Record<string | symbol, unknown>;
        return new Proxy(room, {
          get: (target, prop) => {
            if (prop === 'sheetMigrationRun')
              return async (_doc: string, _name: string, spreadsheet: SplitSpreadsheet) => {
                asked.push(spreadsheet);
                return answer(spreadsheet);
              };
            if (prop === 'sheetCellsDigests')
              return (doc: string, ids: string[]) => cellsDigests(db.env, doc, ids);
            return target[prop];
          },
        });
      },
    },
  } as unknown as Env;
  return { env, asked };
}

const docsNamed = (name: string) =>
  db.sql.prepare('SELECT id, owner_id, trashed_at FROM documents WHERE name = ?').all(name) as {
    id: string;
    owner_id: string;
    trashed_at: number | null;
  }[];

describe('a split run by the worker', () => {
  it('makes the spreadsheet as the owner with the sheets whole, lands the document, twins its links', async () => {
    const doc = await source();
    db.sql.exec(`UPDATE documents SET share_password = 'pw' WHERE id = 'src'`);
    const link = db.sql.prepare(
      `INSERT INTO share_links (code, document_id, role, level, created_at, expiry, expires_at, tab_id)
       VALUES (?, 'src', ?, ?, 1, ?, ?, ?)`,
    );
    link.run('edit-all', 'edit', 'edit', null, null, null);
    link.run('view-week', 'view', 'view', '7d', NOW + 1000, null);
    link.run('view-gone', 'view', 'view', '1d', NOW - 1, null);
    link.run('tab-only', 'view', 'view', null, null, 'b');
    const { env, asked } = envLanding(async (s) => landed(s.documentId));

    const run = await runSheetSplit(env, doc, await seedOf(), NOW);

    const [made] = docsNamed('Mixed Sheets');
    expect(made).toMatchObject({ owner_id: OWNER, trashed_at: null });
    expect(run).toMatchObject({ outcome: 'migrated', kind: 'split', spreadsheetId: made!.id });
    expect(asked).toEqual([
      { documentId: made!.id, name: 'Mixed Sheets', digests: (await seedOf()).digests, edits: 3 },
    ]);
    // The sheet whole, under its own id, in a workbook.
    const [sheet] = await listSheets(db.env, made!.id, { ids: ['costSheet'] });
    expect(sheet?.cells).toHaveLength(2);
    expect(
      db.sql
        .prepare(
          "SELECT json_extract(settings, '$.cardsDocument') AS cards FROM workbook WHERE document_id = ?",
        )
        .all(made!.id)
        .map((r) => ({ ...r })),
    ).toEqual([{ cards: 'src' }]);
    // Twins of the live links to the whole document, ends kept; the password with them.
    const twins = db.sql
      .prepare(
        'SELECT role, expiry, expires_at, tab_id FROM share_links WHERE document_id = ? ORDER BY role',
      )
      .all(made!.id);
    expect(twins.map((t) => ({ ...t }))).toEqual([
      { role: 'edit', expiry: null, expires_at: null, tab_id: null },
      { role: 'view', expiry: '7d', expires_at: NOW + 1000, tab_id: null },
    ]);
    expect(
      db.sql.prepare('SELECT share_password, shareable FROM documents WHERE id = ?').get(made!.id),
    ).toEqual({ share_password: 'pw', shareable: 1 });
    expect(info).toHaveBeenCalledWith('[sheets-migrate] links.twinned src count=2');
  });

  it('finds the spreadsheet an earlier try made rather than making a second', async () => {
    const doc = await source();
    const seed = await seedOf();
    // An earlier try made it and was lost before its document landed.
    const earlier = await makeKeyedSpreadsheet(await ownerContext(), {
      host: doc,
      actor: OWNER,
      key: { tabId: SPLIT_KEY_TAB },
      name: seed.name,
      tag: '[sheets-migrate]',
      content: () => ({ tabs: seed.tabs, sheets: seed.sheets, workbook: seed.workbook }),
    });
    const { env } = envLanding(async (s) => landed(s.documentId));

    const run = await runSheetSplit(env, doc, seed, NOW);

    expect(docsNamed('Mixed Sheets')).toHaveLength(1);
    expect(run).toMatchObject({ spreadsheetId: (earlier as { documentId: string }).documentId });
  });

  it('sends the spreadsheet to the Trash when the landing throws, and throws on', async () => {
    const doc = await source();
    const { env } = envLanding(async () => {
      throw new Error('lost');
    });

    await expect(runSheetSplit(env, doc, await seedOf(), NOW)).rejects.toThrow('lost');

    expect(docsNamed('Mixed Sheets').map((d) => d.trashed_at !== null)).toEqual([true]);
  });

  it('answers a refused create by its status, the room never asked', async () => {
    const doc = await source();
    const seed = await seedOf();
    const { env, asked } = envLanding(async (s) => landed(s.documentId));

    const run = await runSheetSplit(
      env,
      doc,
      { ...seed, sheets: [{ ...seed.sheets[0]!, title: '' }] },
      NOW,
    );

    expect(run).toEqual({ outcome: 'failed', reason: 'spreadsheet_refused 400' });
    expect(asked).toEqual([]);
    expect(docsNamed('Mixed Sheets')).toEqual([]);
  });

  it('fails check=copy and sends the spreadsheet to the Trash when it reads back other cells', async () => {
    const doc = await source();
    const seed = await seedOf();
    const { env, asked } = envLanding(async (s) => landed(s.documentId));

    const run = await runSheetSplit(env, doc, { ...seed, digests: { costSheet: '2:0' } }, NOW);

    expect(run).toEqual({ outcome: 'failed', reason: 'check=copy' });
    expect(asked).toEqual([]);
    expect(docsNamed('Mixed Sheets').map((d) => d.trashed_at !== null)).toEqual([true]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(
        /^\[sheets-migrate\] spreadsheet\.discarded src spreadsheet=\S+ check=copy$/,
      ),
    );
  });

  it('sends the spreadsheet to the Trash when the document fails its half, passing the failure on', async () => {
    const doc = await source();
    const { env } = envLanding(async () => ({
      room: 'room-src',
      outcome: 'failed',
      reason: 'check=cells',
    }));

    const run = await runSheetSplit(env, doc, await seedOf(), NOW);

    expect(run).toEqual({ room: 'room-src', outcome: 'failed', reason: 'check=cells' });
    expect(docsNamed('Mixed Sheets').map((d) => d.trashed_at !== null)).toEqual([true]);
    expect(db.sql.prepare("SELECT 1 FROM share_links WHERE document_id <> 'src'").all()).toEqual(
      [],
    );
  });
});
