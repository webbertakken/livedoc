import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storageFullWords } from '@livedoc/api-schema';
import { searchContent } from './db/content-search';
import { migrateOwnerId } from './db';
import worker from './index';
import { keptCountSelects } from './kept-bytes/kept-triggers';
import { sqliteD1, type SqliteD1 } from './test-sqlite-d1';

// What one person, one network and all guests may put in the shared database (docs/specs/016-platform/kept-bytes.md),
// asked of the whole worker over SQLite with every migration.

const ORIGIN = 'https://docs.test';
const MB = 1_000_000;
const ADA = 'acct_AAAAAAAAAAAAAAAAAAAAAAAA';

let db: SqliteD1;
beforeEach(() => {
  for (const level of ['info', 'warn', 'log', 'error', 'debug'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
  db = sqliteD1({ BETTER_AUTH_SECRET: 's'.repeat(40), APP_BASE_URL: ORIGIN });
});
afterEach(() => vi.restoreAllMocks());

type Caller = Record<string, string>;

async function ask(
  caller: Caller,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const pending: Promise<unknown>[] = [];
  const response = await worker.fetch(
    new Request(`${ORIGIN}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...caller },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    db.env,
    {
      waitUntil: (work: Promise<unknown>) => void pending.push(work),
    } as unknown as ExecutionContext,
  );
  const text = await response.text();
  await Promise.all(pending);
  return {
    status: response.status,
    json: text ? (JSON.parse(text) as Record<string, unknown>) : {},
  };
}

/** A visitor without an account, from a network. */
async function visitor(address = '198.51.100.7'): Promise<Caller> {
  const network = { 'CF-Connecting-IP': address };
  const { json } = await ask(network, 'POST', '/guest-id', {});
  return { ...network, 'X-Owner-Id': String(json.ownerId), 'X-Owner-Sig': String(json.ownerSig) };
}

const shape = (id: string, label: string) => ({
  id,
  type: 'shape',
  shape: 'square',
  x: 0,
  y: 0,
  width: 100,
  height: 60,
  label,
});
const library = (id: string, bytes: number) => ({
  id,
  name: id,
  source: 'drawio',
  items: [
    {
      id: 'one',
      title: 'One',
      width: 100,
      height: 60,
      elements: Array.from({ length: Math.ceil(bytes / 10_000) }, (_, i) =>
        shape(`e${i}`, 'x'.repeat(9_900)),
      ),
    },
  ],
});
const keep = (caller: Caller, id: string, bytes: number) =>
  ask(caller, 'POST', '/shape-libraries', library(id, bytes));

const scalar = (query: string, ...args: string[]): number =>
  Number(Object.values(db.sql.prepare(query).get(...args) ?? { n: 0 })[0] ?? 0);
const kept = (owner: string, store = 'database') =>
  scalar('SELECT bytes FROM kept_owners WHERE owner_id = ? AND store = ?', owner, store);
const setLimit = (column: string, value: number | string) =>
  db.sql.prepare(`UPDATE kept_limits SET ${column} = ? WHERE store = 'database'`).run(value);

function counted(): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const select of keptCountSelects())
    for (const row of db.sql.prepare(select).all()) {
      const key = `${String(row.owner_id)} ${String(row.store)}`;
      totals[key] = (totals[key] ?? 0) + Number(row.bytes);
    }
  return Object.fromEntries(Object.entries(totals).filter(([, bytes]) => bytes > 0));
}
const ledger = () =>
  Object.fromEntries(
    db.sql
      .prepare('SELECT owner_id, store, bytes FROM kept_owners WHERE bytes > 0')
      .all()
      .map((row) => [`${String(row.owner_id)} ${String(row.store)}`, Number(row.bytes)]),
  );

describe('one visitor', () => {
  it('keeps up to a ceiling, reads what is full, and has room again once something goes', async () => {
    const guest = await visitor();
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push(await keep(guest, `lib-${i}`, 1.9 * MB));
    expect(answers.map((a) => a.status)).toEqual([201, 201, 201, 201, 201, 403]);
    expect(answers.at(-1)!.json).toEqual({
      error: 'storage_full',
      reason: 'yours',
      message: storageFullWords('yours', true),
    });
    expect(kept(guest['X-Owner-Id']!)).toBeLessThanOrEqual(10 * MB);

    expect((await ask(guest, 'DELETE', '/shape-libraries/lib-0')).status).toBe(204);
    expect((await keep(guest, 'lib-6', 1.9 * MB)).status).toBe(201);
  });

  it('goes on with small things past it: a document, a folder, a rename', async () => {
    const guest = await visitor();
    setLimit('guest_bytes', 20_000);
    expect((await keep(guest, 'lib', 10_000)).status).toBe(201);
    expect((await keep(guest, 'more', 10_000)).status).toBe(403);
    const made = await ask(guest, 'POST', '/documents', {
      id: 'doc',
      name: 'Plan',
      tabs: [{ id: 't', name: 'Main', elements: [] }],
    });
    expect(made.status).toBe(201);
    expect((await ask(guest, 'POST', '/folders', { id: 'f', name: 'Work' })).status).toBeLessThan(
      300,
    );
    expect((await ask(guest, 'PUT', '/documents/doc', { name: 'Plan B' })).status).toBe(200);
  });

  it('cannot pass it with two requests at the same moment for the last bytes', async () => {
    const guest = await visitor();
    setLimit('guest_bytes', 150_000);
    const both = await Promise.all([keep(guest, 'a', 100_000), keep(guest, 'b', 100_000)]);
    expect(both.map((a) => a.status).sort()).toEqual([201, 403]);
  });

  it('cannot pass it by a larger body in place of a small one', async () => {
    const guest = await visitor();
    setLimit('guest_bytes', 150_000);
    expect((await keep(guest, 'a', 10_000)).status).toBe(201);
    const larger = await ask(guest, 'PUT', '/shape-libraries/a', {
      items: library('a', 200_000).items,
    });
    expect(larger).toMatchObject({ status: 403, json: { error: 'storage_full' } });
    expect(
      (
        await ask(guest, 'POST', '/custom-themes', {
          id: 't',
          name: 'T',
          definition: { x: 'y'.repeat(160_000) },
        })
      ).status,
    ).toBe(403);
  });
});

describe('many visitors', () => {
  it('share the day of the network they come from', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      // An IPv6 home may hold every network of its /48.
      const guest = await visitor(`2001:db8:1:${i + 1}00::1`);
      for (let n = 0; n < 4; n++)
        statuses.push((await keep(guest, `lib-${i}-${n}`, 1.9 * MB)).status);
    }
    expect(statuses.filter((status) => status === 201)).toHaveLength(10);
    const elsewhere = await visitor('2001:db8:2:1::1');
    expect((await keep(elsewhere, 'mine', 1.9 * MB)).status).toBe(201);
  });

  it('share one day, wherever they come from, and an account goes on', async () => {
    setLimit('guests_day_bytes', 3 * MB);
    const first = await visitor('198.51.100.7');
    const second = await visitor('203.0.113.7');
    expect((await keep(first, 'a', 1.9 * MB)).status).toBe(201);
    expect(await keep(second, 'b', 1.9 * MB)).toMatchObject({
      status: 403,
      json: { reason: 'crowd', message: storageFullWords('crowd', true) },
    });
    db.sql
      .prepare(
        `INSERT INTO shape_libraries (id, owner_id, name, source, items, created_at, updated_at) VALUES ('c', ?, 'C', 'drawio', ?, 1, 1)`,
      )
      .run(ADA, 'x'.repeat(1.9 * MB));
    expect(kept(ADA)).toBeGreaterThan(1.9 * MB);
  });
});

describe('a visitor who only reads', () => {
  const openTimeline = (caller: Caller) => ask(caller, 'GET', '/timeline');
  const scopes = () => scalar('SELECT COUNT(*) FROM timeline_scope_state');

  it('counts for the network too, with whatever a read writes down', async () => {
    const guest = await visitor();
    expect((await openTimeline(guest)).status).toBe(200);
    expect(scopes()).toBe(1);
    expect(scalar('SELECT COUNT(*) FROM guest_networks')).toBe(1);
    expect(
      scalar("SELECT count FROM mail_allowance WHERE bucket LIKE 'kept:database:network:%'"),
    ).toBe(kept(guest['X-Owner-Id']!));
  });

  it('writes nothing down for a read that adds nothing', async () => {
    expect((await ask(await visitor(), 'GET', '/shape-libraries')).status).toBe(200);
    expect(scalar('SELECT COUNT(*) FROM guest_networks')).toBe(0);
  });

  it('goes on reading once the network’s day is over, and adds nothing more', async () => {
    setLimit('network_day_bytes', 1_000);
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await openTimeline(await visitor())).status);
    expect(new Set(statuses)).toEqual(new Set([200]));
    const added = scopes();
    expect(added).toBeLessThan(6);
    expect((await openTimeline(await visitor())).status).toBe(200);
    expect(scopes()).toBe(added);
    expect((await openTimeline(await visitor('203.0.113.7'))).status).toBe(200);
    expect(scopes()).toBe(added + 1);
  });

  it('goes on reading with a storage of their own that is full', async () => {
    const guest = await visitor();
    expect((await ask(guest, 'POST', '/folders', { id: 'f', name: 'Work' })).status).toBeLessThan(
      300,
    );
    setLimit('guest_bytes', 100);
    expect((await openTimeline(guest)).status).toBe(200);
    expect(scopes()).toBe(0);
  });
});

const word = (n: number): string => {
  let out = '';
  for (let rest = n; ; rest = Math.floor(rest / 26) - 1) {
    out = String.fromCharCode(97 + (rest % 26)) + out;
    if (rest < 26) return out;
  }
};
const text = (from: number, chars: number): string => {
  let out = '';
  for (let n = from; out.length < chars; n++) out += `${word(n * 7_919 + 20_000)} `;
  return out.slice(0, chars);
};
const written = (id: string, tabs: number, chars: number, from = 1) => ({
  id,
  name: `Document ${id}`,
  tabs: Array.from({ length: tabs }, (_, t) => ({
    id: `${id}-t${t}`,
    name: `Tab ${t}`,
    orderIndex: t,
    elements: [shape(`${id}-e${t}`, text(from + t * 10_000, chars))],
  })),
});

describe('copies of a long document', () => {
  it('keep one person’s words under the ceiling: the oldest document is found by its name alone', async () => {
    setLimit('guest_bytes', MB);
    const guest = await visitor();
    const owner = guest['X-Owner-Id']!;
    const source = written('source', 4, 9_000);
    source.tabs[0]!.elements[0]!.label = `flamingo ${source.tabs[0]!.elements[0]!.label}`;
    expect((await ask(guest, 'POST', '/documents', source)).status).toBe(201);
    await db.flush();
    const copies: string[] = [];
    for (let i = 0; i < 9; i++) {
      const { status, json } = await ask(guest, 'POST', '/documents/source/copy');
      expect(status).toBe(201);
      copies.push((json.document as { id: string }).id);
      await db.flush();
      expect(kept(owner)).toBeLessThanOrEqual(MB);
    }
    const found = (await searchContent(db.env, owner, 'flamingo', Date.now())).map(
      (match) => match.documentId,
    );
    expect(found).toContain(copies.at(-1));
    expect(found).not.toContain(copies[0]);
    expect((await ask(guest, 'GET', `/documents/${copies[0]}`)).status).toBe(200);
  });

  it('add no words at all once the guests’ day is over, and are made all the same', async () => {
    const guest = await visitor();
    expect((await ask(guest, 'POST', '/documents', written('source', 2, 9_000))).status).toBe(201);
    await db.flush();
    setLimit('guests_day_bytes', 20_000);
    const before = scalar('SELECT COUNT(*) FROM content_search');
    expect((await ask(guest, 'POST', '/documents/source/copy')).status).toBe(201);
    await db.flush();
    expect(scalar('SELECT COUNT(*) FROM content_search')).toBe(before);
    expect(scalar('SELECT COUNT(*) FROM outbox')).toBe(0);
  });
});

describe('the rooms of a person’s documents', () => {
  const setRooms = (column: string, value: number) =>
    db.sql.prepare(`UPDATE kept_limits SET ${column} = ? WHERE store = 'rooms'`).run(value);

  it('hold copies up to a ceiling, however small the request for one, and nobody passes it at one moment', async () => {
    const guest = await visitor();
    const owner = guest['X-Owner-Id']!;
    expect((await ask(guest, 'POST', '/documents', written('source', 4, 9_000))).status).toBe(201);
    const one = kept(owner, 'rooms');
    expect(one).toBeGreaterThan(36_000);
    setRooms('guest_bytes', 4.5 * one);
    const copies = await Promise.all(
      Array.from({ length: 6 }, () => ask(guest, 'POST', '/documents/source/copy')),
    );
    expect(copies.map((copy) => copy.status).sort()).toEqual([201, 201, 201, 403, 403, 403]);
    expect(copies.find((copy) => copy.status === 403)!.json).toMatchObject({
      error: 'storage_full',
      reason: 'yours',
    });
    // What is refused leaves nothing, and a copy that goes makes room.
    expect(scalar('SELECT COUNT(*) FROM documents')).toBe(4);
    const { id } = copies.find((copy) => copy.status === 201)!.json.document as { id: string };
    db.sql.prepare('DELETE FROM documents WHERE id = ?').run(id);
    expect((await ask(guest, 'POST', '/documents/source/copy')).status).toBe(201);
  });

  it('are counted as the room says, and what is open is never refused for it', async () => {
    const guest = await visitor();
    await ask(guest, 'POST', '/documents', written('doc', 1, 100));
    setRooms('guest_bytes', 1_000);
    const { drainOutbox } = await import('./document-room/document-outbox');
    db.sql.exec("INSERT INTO outbox (document_id, kind, key) VALUES ('doc', 'summary', '')");
    await drainOutbox(db.env, 'doc', 5_000_000);
    expect(kept(guest['X-Owner-Id']!, 'rooms')).toBe(20 * 262_144);
    expect(ledger()).toEqual(counted());
  });
});

// A hundred of the longest tabs are indexed for real, about two seconds of work. Its wall-clock limit is a backstop for a crowded machine, never a budget.
const HEAVY_TEST_TIMEOUT_MS = 30_000;

describe('a person of today with the largest documents', () => {
  it(
    'notices nothing: every word of 200 long tabs is found, and nothing is refused',
    { timeout: HEAVY_TEST_TIMEOUT_MS },
    async () => {
      // Four times the most words anybody keeps, on an account.
      db.sql
        .prepare(
          `INSERT INTO documents (id, owner_id, name, saved_at, created_at) VALUES ('big', ?, 'Big', 1, 1)`,
        )
        .run(ADA);
      const { contentSearchStatements } = await import('./db/content-search');
      const { tell } = await import('./kept-bytes/kept-units');
      for (let t = 0; t < 100; t++) {
        const told = contentSearchStatements(
          db.env,
          'big',
          `t${t}`,
          `Tab ${t}`,
          text(t * 9_000, 26_000),
        );
        expect(await tell(db.env, told)).toEqual([]);
      }
      expect(scalar('SELECT COUNT(*) FROM content_search')).toBe(100);
      expect(kept(ADA)).toBeLessThan(20 * MB);
    },
  );
});

describe('a guest who becomes an account', () => {
  it('takes along what they keep, also past what the account may hold', async () => {
    const guest = await visitor();
    const owner = guest['X-Owner-Id']!;
    for (let i = 0; i < 4; i++) expect((await keep(guest, `lib-${i}`, 1.9 * MB)).status).toBe(201);
    expect((await ask(guest, 'POST', '/documents', written('doc', 2, 9_000))).status).toBe(201);
    await ask(guest, 'PUT', '/preferences', { grid: true });
    await db.flush();
    const before = kept(owner);
    setLimit('account_bytes', MB);

    await migrateOwnerId(db.env, owner, ADA);

    // The guest's network stays theirs until it is swept.
    const network = 256 + 32;
    expect(kept(ADA)).toBe(before - network);
    expect(kept(owner)).toBe(network);
    expect(scalar('SELECT COUNT(*) FROM shape_libraries WHERE owner_id = ?', ADA)).toBe(4);
    expect(scalar('SELECT COUNT(*) FROM kept_transfers')).toBe(0);
  });
});

describe('the count', () => {
  it('is what the rows say, whatever was made, changed, passed on and deleted', async () => {
    const guest = await visitor();
    const owner = guest['X-Owner-Id']!;
    await ask(guest, 'POST', '/documents', written('one', 2, 3_000));
    await ask(guest, 'POST', '/documents', written('two', 1, 3_000));
    await ask(guest, 'POST', '/documents/one/share', { role: 'view' });
    await ask(guest, 'POST', '/folders', { id: 'f', name: 'Work' });
    await ask(guest, 'PUT', '/documents/two', { name: 'A much longer name than before' });
    await ask(guest, 'PUT', '/participants', { id: owner, name: 'Otter', color: '#fff' });
    await ask(guest, 'POST', '/tags', { id: 'g', name: 'Later', colour: 'blue' });
    await keep(guest, 'lib', 20_000);
    await db.flush();
    expect(Object.keys(ledger())).toContain(`${owner} database`);
    expect(ledger()).toEqual(counted());

    await migrateOwnerId(db.env, owner, ADA);
    expect(ledger()).toEqual(counted());

    db.sql.exec("DELETE FROM documents WHERE id = 'one'");
    expect(ledger()).toEqual(counted());
    db.sql.exec('DELETE FROM documents; DELETE FROM tags; DELETE FROM shape_libraries;');
    expect(ledger()).toEqual(counted());
  });
});

describe('a database that fills', () => {
  it('first takes nothing large from guests, then from nobody, and saving, sharing and deleting go on', async () => {
    const guest = await visitor();
    expect((await ask(guest, 'POST', '/documents', written('doc', 1, 100))).status).toBe(201);
    expect((await keep(guest, 'lib', 10_000)).status).toBe(201);
    const insert = (id: string) =>
      db.sql
        .prepare(
          `INSERT INTO shape_libraries (id, owner_id, name, source, items, created_at, updated_at) VALUES (?, ?, ?, 'drawio', ?, 1, 1)`,
        )
        .run(id, ADA, id, 'x'.repeat(10_000));

    setLimit('closed_to', 'guests');
    expect(await keep(guest, 'more', 10_000)).toMatchObject({
      status: 403,
      json: { reason: 'everyone' },
    });
    insert('of-ada');

    setLimit('closed_to', 'everyone');
    expect(() => insert('more-of-ada')).toThrow('kept_full:everyone');
    expect((await ask(guest, 'PUT', '/documents/doc', { name: 'Renamed' })).status).toBe(200);
    expect(
      (await ask(guest, 'POST', '/documents/doc/share', { role: 'view' })).status,
    ).toBeLessThan(300);
    expect((await ask(guest, 'DELETE', '/shape-libraries/lib')).status).toBe(204);
    expect((await ask(guest, 'DELETE', '/documents/doc')).status).toBeLessThan(300);
  });
});
