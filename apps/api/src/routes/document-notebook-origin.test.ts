import { describe, expect, it } from 'vitest';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { makeTestRouteContext } from './test-route-context';
import { handleDocuments } from './documents';

// docs/specs/020-import-export/remarkable-import.md "Notebook origin": written by a create or a PUT (R19), found by a
// notebook's id, left behind by a copy, refused whole when malformed.
const MODIFIED = Date.UTC(2026, 10, 29);
const origin = (over: Record<string, unknown> = {}) => ({
  notebookId: 'nb-1',
  modifiedAt: MODIFIED,
  pages: [{ pageId: 'p-1', tabId: 't-1', rev: 1, fingerprint: '0123456789abcdef' }],
  ...over,
});
const notes = [
  {
    notebookId: 'nb-9',
    modifiedAt: MODIFIED,
    tabId: 't-1',
    layerId: 'layer_notes',
    fingerprint: '0123456789abcdef',
  },
];

type Call = {
  owner?: string | null;
  body?: unknown;
  headers?: Record<string, string>;
};

function api(db: SqliteD1) {
  const call = (method: string, path: string, o: Call = {}) =>
    handleDocuments(
      makeTestRouteContext(method, path, {
        env: db.env,
        owner: o.owner === undefined ? 'owner' : o.owner,
        body: o.body,
        headers: o.headers,
      }),
    );
  const create = (id: string, extra: Record<string, unknown> = {}, owner = 'owner') =>
    call('POST', '/api/documents', {
      owner,
      body: {
        id,
        name: `Doc ${id}`,
        tabs: [{ id: `t-${id}`, name: 'Page 1', elements: [] }],
        ...extra,
      },
    });
  const stored = (id: string) =>
    db.sql
      .prepare('SELECT notebook_origin, notebook_notes FROM documents WHERE id = ?')
      .get(id) as {
      notebook_origin: string | null;
      notebook_notes: string | null;
    };
  return { call, create, stored };
}

describe('POST /api/documents with a notebook origin', () => {
  it('writes the origin and notes with the new document, stamped with the api clock', async () => {
    const db = sqliteD1();
    const { call, create } = api(db);
    const before = Date.now();
    const res = await create('d1', {
      notebookOrigin: { ...origin(), syncedAt: 5 },
      notebookNotes: notes,
    });
    expect(res.status).toBe(201);
    const { document } = await (
      await call('GET', '/api/documents/d1')
    ).json<{
      document: { notebookOrigin: { syncedAt: number }; notebookNotes: unknown };
    }>();
    expect(document.notebookOrigin).toEqual({ ...origin(), syncedAt: expect.any(Number) });
    expect(document.notebookOrigin.syncedAt).toBeGreaterThanOrEqual(before);
    expect(document.notebookNotes).toEqual(notes);
  });

  it('refuses a malformed origin before anything is written', async () => {
    const db = sqliteD1();
    const { create } = api(db);
    const res = await create('d1', { notebookOrigin: origin({ notebookId: 'a b' }) });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_notebook_origin' });
    expect(db.sql.prepare('SELECT COUNT(*) AS n FROM documents').get()).toEqual({ n: 0 });
  });

  it('refuses malformed notes', async () => {
    const db = sqliteD1();
    const res = await api(db).create('d1', { notebookNotes: [{ notebookId: 'x' }] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_notebook_origin' });
  });

  it('reads null for a document made from no notebook', async () => {
    const db = sqliteD1();
    const { call, create } = api(db);
    await create('d1');
    const { document } = await (
      await call('GET', '/api/documents/d1')
    ).json<{
      document: Record<string, unknown>;
    }>();
    expect(document.notebookOrigin).toBeNull();
    expect(document.notebookNotes).toBeNull();
  });

  it('never rewrites it on a re-commit of an id the caller holds', async () => {
    const db = sqliteD1();
    const { create, stored } = api(db);
    await create('d1', { notebookOrigin: origin() });
    await create('d1', { notebookOrigin: origin({ notebookId: 'nb-2' }), notebookNotes: notes });
    expect(JSON.parse(stored('d1').notebook_origin!)).toMatchObject({ notebookId: 'nb-1' });
    expect(stored('d1').notebook_notes).toBeNull();
  });
});

// The pages of an origin as the database holds it.
const pagesOf = (stored: string) => (JSON.parse(stored) as { pages: unknown[] }).pages;

describe('a notebook origin\u2019s page fingerprints', () => {
  it('are kept, and stored as none for a client from before them', async () => {
    const db = sqliteD1();
    const { create, stored } = api(db);
    await create('d1', { notebookOrigin: origin() });
    await create('d2', {
      notebookOrigin: origin({ pages: [{ pageId: 'p-1', tabId: 't-1', rev: 1 }] }),
    });
    expect(pagesOf(stored('d1').notebook_origin!)).toEqual([
      { pageId: 'p-1', tabId: 't-1', rev: 1, fingerprint: '0123456789abcdef' },
    ]);
    expect(pagesOf(stored('d2').notebook_origin!)).toEqual([
      { pageId: 'p-1', tabId: 't-1', rev: 1, fingerprint: null },
    ]);
  });

  it('are refused when malformed, with nothing written', async () => {
    const { call, create } = api(sqliteD1());
    await create('d1', { notebookOrigin: origin() });
    const res = await call('PUT', '/api/documents/d1', {
      body: {
        notebookOrigin: origin({
          pages: [{ pageId: 'p-1', tabId: 't-1', rev: 1, fingerprint: 'nope' }],
        }),
      },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'invalid_notebook_origin' });
  });
});

describe('PUT /api/documents/:id with a notebook origin', () => {
  it('writes it beside a rename, and leaves it alone when absent', async () => {
    const db = sqliteD1();
    const { call, create, stored } = api(db);
    await create('d1', { notebookOrigin: origin() });
    const next = origin({
      modifiedAt: MODIFIED + 1,
      pages: [{ pageId: 'p-1', tabId: 't-1', rev: 3, fingerprint: 'fedcba9876543210' }],
    });
    const res = await call('PUT', '/api/documents/d1', {
      body: { name: 'Renamed', notebookOrigin: next },
    });
    expect(res.status).toBe(200);
    expect(JSON.parse(stored('d1').notebook_origin!)).toEqual({
      ...next,
      syncedAt: expect.any(Number),
    });
    await call('PUT', '/api/documents/d1', { body: { name: 'Again' } });
    expect(JSON.parse(stored('d1').notebook_origin!)).toMatchObject({ pages: [{ rev: 3 }] });
  });

  it('writes the notes, and clears both with null', async () => {
    const db = sqliteD1();
    const { call, create, stored } = api(db);
    await create('d1', { notebookOrigin: origin() });
    await call('PUT', '/api/documents/d1', { body: { notebookNotes: notes } });
    expect(JSON.parse(stored('d1').notebook_notes!)).toEqual(notes);
    await call('PUT', '/api/documents/d1', { body: { notebookOrigin: null, notebookNotes: null } });
    expect(stored('d1')).toEqual({ notebook_origin: null, notebook_notes: null });
  });

  it('refuses a malformed origin, writing nothing, not even the rename', async () => {
    const db = sqliteD1();
    const { call, create } = api(db);
    await create('d1', { notebookOrigin: origin() });
    const res = await call('PUT', '/api/documents/d1', {
      body: { name: 'Renamed', notebookOrigin: origin({ pages: 'x' }) },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_notebook_origin' });
    expect(db.sql.prepare('SELECT name FROM documents WHERE id = ?').get('d1')).toEqual({
      name: 'Doc d1',
    });
  });

  it('refuses malformed notes', async () => {
    const db = sqliteD1();
    const { call, create } = api(db);
    await create('d1');
    const res = await call('PUT', '/api/documents/d1', { body: { notebookNotes: 'x' } });
    expect(res.status).toBe(400);
  });

  it("refuses a share link's editor 403, who may still rename", async () => {
    const db = sqliteD1();
    const { call, create, stored } = api(db);
    await create('d1', { notebookOrigin: origin() });
    db.sql.exec(`
      UPDATE documents SET shareable = 1 WHERE id = 'd1';
      INSERT INTO share_links (code, document_id, role, created_at) VALUES ('EDITCODE1', 'd1', 'edit', 1);
    `);
    const visitor = { owner: 'visitor', headers: { 'X-Share-Code': 'EDITCODE1' } };
    const refused = await call('PUT', '/api/documents/d1', {
      ...visitor,
      body: { notebookOrigin: null },
    });
    expect(refused.status).toBe(403);
    expect(stored('d1').notebook_origin).not.toBeNull();
    const renamed = await call('PUT', '/api/documents/d1', {
      ...visitor,
      body: { name: 'Theirs' },
    });
    expect(renamed.status).toBe(200);
  });
});

type Listed = { notebooks: Record<string, unknown>[] };

describe('GET /api/documents by notebook', () => {
  let db_: SqliteD1;
  async function seeded() {
    const db = sqliteD1();
    db_ = db;
    const a = api(db);
    await a.create('d1', { notebookOrigin: origin() });
    await a.create('d2', { notebookOrigin: origin({ notebookId: 'nb-2' }) });
    await a.create('d3', { notebookOrigin: origin({ notebookId: 'nb-3' }) });
    await a.create('other', { notebookOrigin: origin() }, 'stranger');
    await a.create('plain');
    await a.create('board', { notebookNotes: [{ ...notes[0], notebookId: 'nb-1' }] });
    expect((await a.call('DELETE', '/api/documents/d3')).status).toBeLessThan(300);
    return a;
  }

  it("finds the caller's own live document made from that notebook", async () => {
    const { call } = await seeded();
    const res = await call('GET', '/api/documents?notebook=nb-1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      notebooks: [
        {
          documentId: 'd1',
          name: 'Doc d1',
          folderId: null,
          teamId: null,
          inTrash: false,
          notebookOrigin: { ...origin(), syncedAt: expect.any(Number) },
        },
      ],
    });
  });

  it('leaves out a document in the Trash', async () => {
    const { call } = await seeded();
    expect(await (await call('GET', '/api/documents?notebook=nb-3')).json()).toEqual({
      notebooks: [],
    });
  });

  it('lists every document made from a notebook, the Trash included, for notebooks=all', async () => {
    const { call } = await seeded();
    const { notebooks } = await (await call('GET', '/api/documents?notebooks=all')).json<Listed>();
    expect(notebooks.map((n) => [n.documentId, n.inTrash]).sort()).toEqual([
      ['d1', false],
      ['d2', false],
      ['d3', true],
    ]);
  });

  it('refuses a malformed notebook id and an unknown notebooks value', async () => {
    const { call } = await seeded();
    const bad = await call('GET', '/api/documents?notebook=a%20b');
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'invalid_notebook_origin' });
    expect((await call('GET', '/api/documents?notebooks=some')).status).toBe(400);
  });

  it('leaves out a document whose stored origin cannot be read', async () => {
    const { call } = await seeded();
    db_.sql.exec(`UPDATE documents SET notebook_origin = '{"notebookId":"nb-1"}' WHERE id = 'd1'`);
    expect(await (await call('GET', '/api/documents?notebook=nb-1')).json()).toEqual({
      notebooks: [],
    });
  });

  it('answers the plain list as before', async () => {
    const { call } = await seeded();
    const listed = await (await call('GET', '/api/documents')).json<{ documents: unknown[] }>();
    expect(listed.documents).toHaveLength(4);
  });

  it('needs an identity', async () => {
    const { call } = await seeded();
    expect((await call('GET', '/api/documents?notebook=nb-1', { owner: null })).status).toBe(400);
  });
});

describe('copying a document made from a notebook', () => {
  it('leaves the origin and notes behind', async () => {
    const db = sqliteD1();
    const { call, create, stored } = api(db);
    await create('d1', { notebookOrigin: origin(), notebookNotes: notes });
    const res = await call('POST', '/api/documents/d1/copy', { body: { name: 'Mine' } });
    expect(res.status).toBeLessThan(300);
    const { document } = await res.json<{ document: { id: string } }>();
    expect(stored(document.id)).toEqual({ notebook_origin: null, notebook_notes: null });
  });

  it('a stored origin that cannot be read reads as none', async () => {
    const db = sqliteD1();
    const { call, create } = api(db);
    await create('d1');
    db.sql.exec(`UPDATE documents SET notebook_origin = '{', notebook_notes = '[' WHERE id = 'd1'`);
    const { document } = await (
      await call('GET', '/api/documents/d1')
    ).json<{
      document: Record<string, unknown>;
    }>();
    expect(document.notebookOrigin).toBeNull();
    expect(document.notebookNotes).toBeNull();
  });
});
