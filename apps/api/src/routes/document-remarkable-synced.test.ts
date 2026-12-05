import { beforeEach, describe, expect, it } from 'vitest';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { makeTestRouteContext } from './test-route-context';
import { handleDocuments } from './documents';
import { handleFolders } from './folders';

// docs/specs/020-import-export/remarkable-import.md "Folders that sync to the tablet" (R38, R41): the setting through the
// folder route, and the listing of the documents it covers through the document collection, on a real schema.

let db: SqliteD1;

const as = (owner: string) => (method: string, path: string, body?: unknown) =>
  makeTestRouteContext(method, path, { env: db.env, owner, body });

const folder = (owner: string, id: string, parentId: string | null = null) =>
  handleFolders(as(owner)('POST', '/api/folders', { id, name: id, parentId }));

const setting = (owner: string, id: string, remarkableSync: unknown) =>
  handleFolders(as(owner)('PUT', `/api/folders/${id}`, { remarkableSync }));

const createDoc = (owner: string, id: string, folderId: string | null) =>
  handleDocuments(
    as(owner)('POST', '/api/documents', {
      id,
      name: `Doc ${id}`,
      folderId,
      tabs: [{ id: `t-${id}`, name: 'Page 1', elements: [] }],
    }),
  );

const synced = async (owner = 'owner', query = 'remarkable=synced') => {
  const res = await handleDocuments(as(owner)('GET', `/api/documents?${query}`));
  return { status: res.status, body: await res.json<Record<string, unknown>>() };
};

beforeEach(() => {
  db = sqliteD1();
});

describe('the folder setting, then the listing it drives', () => {
  it('lists nothing until a folder is set on, then every document inside it', async () => {
    await folder('owner', 'games');
    await folder('owner', 'td', 'games');
    await createDoc('owner', 'a', 'games');
    await createDoc('owner', 'b', 'td');
    await createDoc('owner', 'c', null);

    expect((await synced()).body).toEqual({ synced: [], truncated: false });

    const put = await setting('owner', 'games', true);
    expect((await put.json<{ folder: { remarkableSync: boolean } }>()).folder.remarkableSync).toBe(
      true,
    );

    const listed = (await synced()).body as { synced: { documentId: string; tabCount: number }[] };
    expect(listed.synced.map((d) => d.documentId).sort()).toEqual(['a', 'b']);
    expect(listed.synced.every((d) => d.tabCount === 1)).toBe(true);
  });

  it('stops listing a folder once its setting is off', async () => {
    await folder('owner', 'games');
    await createDoc('owner', 'a', 'games');
    await setting('owner', 'games', true);
    await setting('owner', 'games', false);

    expect((await synced()).body.synced).toEqual([]);
  });

  it('lists a document at once when it is moved into a synced folder', async () => {
    await folder('owner', 'games');
    await folder('owner', 'notes');
    await createDoc('owner', 'a', 'notes');
    await setting('owner', 'games', true);
    expect((await synced()).body.synced).toEqual([]);

    const move = await handleDocuments(
      as('owner')('PUT', '/api/documents/a/folder', { folderId: 'games' }),
    );
    expect(move.status).toBe(204);
    expect(((await synced()).body.synced as unknown[]).length).toBe(1);
  });

  it('keeps one person’s setting out of another’s listing', async () => {
    await folder('owner', 'games');
    await createDoc('owner', 'a', 'games');
    await setting('owner', 'games', true);

    expect((await synced('other')).body).toEqual({ synced: [], truncated: false });
  });

  it('refuses a stranger setting someone else’s folder', async () => {
    await folder('owner', 'games');

    expect((await setting('other', 'games', true)).status).toBe(403);
    expect((await synced()).body.synced).toEqual([]);
  });

  it('refuses a value that is not a boolean, and a listing value it does not know', async () => {
    await folder('owner', 'games');

    expect((await setting('owner', 'games', 'yes')).status).toBe(400);
    const unknown = await synced('owner', 'remarkable=all');
    expect(unknown.status).toBe(400);
    expect(unknown.body).toEqual({ error: 'invalid_remarkable_query' });
  });

  it('reads a new folder as off', async () => {
    const created = await folder('owner', 'games');
    expect(
      (await created.json<{ folder: { remarkableSync: boolean } }>()).folder.remarkableSync,
    ).toBe(false);
  });
});
