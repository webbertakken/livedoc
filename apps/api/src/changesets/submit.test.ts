import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Element } from '@livedoc/document';
import { getDocument } from '../db';
import { seedTabs } from '../db/tabs';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import { parseChangesetRequest } from './request';
import { submitChangeset } from './submit';
import type { SpreadsheetAsk, SpreadsheetMaker } from '../linked-spreadsheets/spreadsheet-maker';

// A maker that records what it is asked to make, naming each one S1, S2, ...
function noSpreadsheets(): SpreadsheetMaker & { asked: SpreadsheetAsk[] } {
  const asked: SpreadsheetAsk[] = [];
  return {
    asked,
    make: async (ask) => {
      asked.push(ask);
      return { documentId: `S${asked.length}`, name: ask.name };
    },
    discard: async () => {},
  };
}

// The pipeline's attempt loop and relay (docs/specs/024-agents/agent-changesets.md "The
// pipeline" steps 9 and 10), on real SQLite with an injected interleaving.

const box = (id: string, label = id): Element => ({
  id,
  type: 'shape',
  shape: 'square',
  x: 0,
  y: 0,
  width: 120,
  height: 60,
  label,
});

function roomThat(relay: 'ok' | 'throws') {
  return {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: async (url: string) => {
        if (url.includes('/selections')) return Response.json({ selections: [] });
        if (relay === 'throws') throw new Error('room gone');
        return new Response(null, { status: 204 });
      },
    }),
  };
}

async function setUp(relay: 'ok' | 'throws' = 'ok'): Promise<SqliteD1> {
  const db = sqliteD1({ DOCUMENT_ROOM: roomThat(relay) } as unknown as Partial<Env>);
  db.sql.exec(`INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at)
               VALUES ('D', 'user_o', 'Doc', 0, 1, 1)`);
  await seedTabs(db.env, 'D', [{ id: 't1', name: 'T', elements: [box('a'), box('b')] }]);
  return db;
}

async function submit(db: SqliteD1, operations: unknown[]) {
  const parsed = parseChangesetRequest({ operations });
  if (!parsed.ok) throw new Error('bad request');
  return submitChangeset({
    env: db.env,
    document: (await getDocument(db.env, 'D'))!,
    tabId: 't1',
    request: parsed.value,
    dryRun: false,
    author: { id: 'user_o', name: 'W', color: '#000' },
    tokenId: 'tok_1',
    frontDoor: 'Api',
    spreadsheets: noSpreadsheets(),
  });
}

const labels = (db: SqliteD1) =>
  (
    JSON.parse(db.sql.prepare("SELECT data FROM tabs WHERE id = 't1'").get()!.data as string) as {
      elements: Element[];
    }
  ).elements.map((e) => [e.id, (e as { label?: string }).label]);

// Every tab write the pipeline sends meets a person's save first, `times` times.
function interleave(db: SqliteD1, times: number) {
  const batch = db.env.DOCUMENT_DB.batch.bind(db.env.DOCUMENT_DB);
  let left = times;
  db.env.DOCUMENT_DB.batch = async (statements: D1PreparedStatement[]) => {
    const writesTab = statements.some((s) =>
      /INSERT INTO tabs/.test((s as unknown as { query: string }).query),
    );
    if (writesTab && left > 0) {
      left -= 1;
      const row = db.sql.prepare("SELECT data FROM tabs WHERE id = 't1'").get()!;
      const data = JSON.parse(row.data as string) as { elements: Element[] };
      data.elements = data.elements.map((e) => (e.id === 'b' ? box('b', `person ${left}`) : e));
      db.sql
        .prepare("UPDATE tabs SET data = ?, rev = rev + 1 WHERE id = 't1'")
        .run(JSON.stringify(data));
    }
    return batch(statements);
  };
}

afterEach(() => vi.restoreAllMocks());

describe('submitChangeset', () => {
  it('repeats a lost race once, compiling on the winner, keeping its write', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = await setUp();
    interleave(db, 1);
    const res = await submit(db, [{ op: 'set', target: 'a', fields: { label: 'agent' } }]);
    expect(res.status).toBe(200);
    expect(labels(db)).toEqual([
      ['a', 'agent'],
      ['b', 'person 0'],
    ]);
    expect(warn).toHaveBeenCalledWith(
      '[changeset] lost-race',
      expect.objectContaining({ attempt: 1 }),
    );
  });

  it('answers tab_busy after a second lost race, writing nothing of its own', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = await setUp();
    interleave(db, 2);
    const res = await submit(db, [{ op: 'set', target: 'a', fields: { label: 'agent' } }]);
    expect(res).toMatchObject({ status: 409, body: { error: 'tab_busy' } });
    expect(labels(db)[0]).toEqual(['a', 'a']);
    expect(db.sql.prepare('SELECT COUNT(*) AS n FROM agent_changesets').get()!.n).toBe(0);
  });

  it('answers 200 when the relay throws: D1 holds the changeset, and the warning says so', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = await setUp('throws');
    const res = await submit(db, [{ op: 'rm', target: 'b' }]);
    expect(res.status).toBe(200);
    expect(db.sql.prepare('SELECT COUNT(*) AS n FROM agent_changesets').get()!.n).toBe(1);
    expect(warn).toHaveBeenCalledWith(
      '[changeset] relay-failed',
      expect.objectContaining({ documentId: 'D' }),
    );
  });
});

// docs/specs/029-sheets/templates.md "Agents elsewhere": a replace that lands a spreadsheet template makes the
// spreadsheet before the tab is written, and the tab becomes the Dashboard linking it; no sheet in the document.
describe('a spreadsheet template', () => {
  it('makes the spreadsheet and links it when a replace lands the template', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const db = await setUp();
    const parsed = parseChangesetRequest({ replace: { template: 'timesheet' } });
    if (!parsed.ok) throw new Error('bad request');
    const maker = noSpreadsheets();
    const res = await submitChangeset({
      env: db.env,
      document: (await getDocument(db.env, 'D'))!,
      // A new tab: the template makes it a Dashboard, in Plan.
      tabId: 't-sheet',
      request: parsed.value,
      dryRun: false,
      author: { id: 'user_o', name: 'W', color: '#000' },
      tokenId: 'tok_1',
      frontDoor: 'Api',
      spreadsheets: maker,
    });
    expect(res.status).toBeLessThan(300);
    expect(maker.asked).toEqual([{ tabId: 't-sheet', template: 'timesheet', name: 'Timesheet' }]);
    expect(db.sql.prepare("SELECT id FROM sheets WHERE document_id = 'D'").all()).toEqual([]);
    const tab = JSON.parse(
      db.sql.prepare("SELECT data FROM tabs WHERE id = 't-sheet'").get()!.data as string,
    ) as {
      kind?: string;
      elements: unknown[];
      dashboard: { rows: { slots: { content?: unknown }[] }[] };
    };
    expect(tab).toMatchObject({ kind: 'dashboard', elements: [] });
    expect(tab.dashboard.rows[0]!.slots[0]!.content).toEqual({
      type: 'spreadsheet',
      documentId: 'S1',
    });
  });

  it('passes on the refusal of a spreadsheet that cannot be made, writing nothing', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const db = await setUp();
    const parsed = parseChangesetRequest({ replace: { template: 'timesheet' } });
    if (!parsed.ok) throw new Error('bad request');
    const res = await submitChangeset({
      env: db.env,
      document: (await getDocument(db.env, 'D'))!,
      tabId: 't-sheet',
      request: parsed.value,
      dryRun: false,
      author: { id: 'user_o', name: 'W', color: '#000' },
      tokenId: 'tok_1',
      frontDoor: 'Api',
      spreadsheets: {
        make: async () => ({ status: 402, body: { error: 'usage_exceeded' } }),
        discard: async () => {},
      },
    });
    expect(res).toEqual({ status: 402, body: { error: 'usage_exceeded' } });
    expect(db.sql.prepare("SELECT COUNT(*) AS n FROM tabs WHERE id = 't-sheet'").get()).toEqual({
      n: 0,
    });
  });

  // docs/specs/024-agents/agent-changesets.md "Sheets only in Plan".
  it('refuses one landing on a tab not in Plan, making no sheet', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const db = await setUp();
    const parsed = parseChangesetRequest({ replace: { template: 'timesheet' } });
    if (!parsed.ok) throw new Error('bad request');
    const res = await submitChangeset({
      env: db.env,
      document: (await getDocument(db.env, 'D'))!,
      tabId: 't1',
      request: parsed.value,
      dryRun: false,
      author: { id: 'user_o', name: 'W', color: '#000' },
      tokenId: 'tok_1',
      frontDoor: 'Api',
      spreadsheets: noSpreadsheets(),
    });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ error: 'invalid_value' });
    expect(db.sql.prepare("SELECT id FROM sheets WHERE document_id = 'D'").all()).toEqual([]);
  });
});

// docs/specs/029-sheets/spreadsheet.md "The workbook shape": an agent's changeset never adds a tab of another kind
// to a spreadsheet.
describe('a changeset on a spreadsheet', () => {
  it('refuses making a tab of another kind, writing nothing', async () => {
    const db = await setUp();
    db.sql.exec(
      `INSERT INTO workbook (document_id, format, settings, created_at, updated_at)
       VALUES ('D', 'ods', '{"locale":"en-GB","timeZone":"UTC","recalc":"change","iterate":{"on":false,"max":50,"threshold":0.05}}', 1, 1)`,
    );
    const parsed = parseChangesetRequest({ replace: { elements: [box('x')] } });
    if (!parsed.ok) throw new Error('bad request');
    const result = await submitChangeset({
      env: db.env,
      document: (await getDocument(db.env, 'D'))!,
      tabId: 'new-tab',
      request: parsed.value,
      dryRun: false,
      author: { id: 'user_o', name: 'W', color: '#000' },
      tokenId: 'tok_1',
      frontDoor: 'Api',
      spreadsheets: noSpreadsheets(),
    });
    expect(result).toEqual({ status: 409, body: { error: 'tab_kind_mixed' } });
    expect(db.sql.prepare("SELECT COUNT(*) AS n FROM tabs WHERE id = 'new-tab'").get()).toEqual({
      n: 0,
    });
  });
});
