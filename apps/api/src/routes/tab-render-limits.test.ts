// A tab's picture is drawn once for each change, for whoever may see it, and has an end (docs/specs/006-document/
// document-snapshots.md "Drawn once", "A drawing has an end").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { fakeCaches } from '../test-fake-caches';
import { makeTestRouteContext } from './test-route-context';
import { handleDocuments } from './documents';

let sql: SqliteD1;
let logged: string[];

const ask = (path = 't1/render.svg', owner = 'owner') =>
  handleDocuments(
    makeTestRouteContext('GET', `/api/documents/d1/tabs/${path}`, { env: sql.env, owner }),
  );
const drawings = () => logged.filter((line) => line === '[drawing] drawn').length;

const box = (i: number, label = 'Web app') => ({
  id: `b${i}`,
  type: 'shape',
  shape: 'square',
  x: i * 160,
  y: 0,
  width: 100,
  height: 60,
  label,
});
// Every line passes every box.
const crossed = (n: number) => [
  ...Array.from({ length: n }, (_, i) => box(i)),
  ...Array.from({ length: n }, (_, i) => ({
    id: `a${i}`,
    type: 'arrow',
    from: { kind: 'free', x: -50, y: 30 + i / 1000 },
    to: { kind: 'free', x: n * 160, y: 30 },
  })),
];
const store = (elements: unknown[], rev = 1) =>
  sql.sql
    .prepare(
      `INSERT INTO tabs (id, name, data, updated_at, rev) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, rev = excluded.rev`,
    )
    .run('t1', 'Main', JSON.stringify({ elements }), rev, rev);

beforeEach(() => {
  sql = sqliteD1();
  sql.sql.exec(`
    INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at) VALUES ('d1', 'owner', 'Shop', 0, 1, 1);
  `);
  store([box(0)]);
  sql.sql.exec(
    `INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES ('d1', 't1', 0, 1)`,
  );
  logged = [];
  const log = (line: unknown) => void logged.push(String(line));
  vi.spyOn(console, 'info').mockImplementation(log);
  vi.spyOn(console, 'warn').mockImplementation(log);
  vi.spyOn(console, 'debug').mockImplementation(() => undefined);
  vi.stubGlobal('caches', fakeCaches());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a tab drawn for a reader', () => {
  it('is drawn once, and the second request draws nothing', async () => {
    const first = await (await ask()).text();
    const again = await ask();
    expect(await again.text()).toBe(first);
    expect(again.headers.get('Cache-Control')).toBe('no-store');
    expect(drawings()).toBe(1);
  });

  it('is drawn once for requests sent all at once', async () => {
    const all = await Promise.all(Array.from({ length: 20 }, () => ask()));
    expect(new Set(all.map((res) => res.status))).toEqual(new Set([200]));
    expect(drawings()).toBe(1);
  });

  it('is drawn again once the tab has changed', async () => {
    await ask();
    store([box(0, 'Database')], 2);
    expect(await (await ask()).text()).toContain('Database');
    expect(drawings()).toBe(2);
  });

  it('is not shown to one who may not see it, though it is kept', async () => {
    await ask();
    const refused = await ask(undefined, 'stranger');
    expect(refused.status).toBe(403);
    expect(await refused.text()).not.toContain('Web app');
  });

  it('is still drawn on a host that keeps nothing', async () => {
    vi.stubGlobal('caches', undefined);
    expect((await ask()).status).toBe(200);
    expect((await ask()).status).toBe(200);
    expect(drawings()).toBe(2);
  });

  it('is still answered when it cannot be kept', async () => {
    vi.stubGlobal('caches', { open: () => Promise.reject(new Error('no cache')) });
    expect((await ask()).status).toBe(200);
    expect(logged).toContain('[drawing] picture not kept');
  });
});

describe('a tab too large to draw', () => {
  it('is refused in words a person can act on, and is not tried again', async () => {
    store(crossed(1200), 2);
    const res = await ask();
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      error: 'drawing_too_large',
      message: expect.stringContaining('Open it in the editor'),
    });
    expect((await ask()).status).toBe(413);
    expect(logged.filter((line) => line === '[drawing] stopped, too large')).toHaveLength(1);
  });
});
