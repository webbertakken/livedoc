import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DOCUMENT_CONVERSION_HEADER, WORKBENCH_SESSION_PREFIX } from '@livedoc/api-schema';
import { hashWorkbenchSecret } from '../auth/workbench-session';
import { mintApiToken } from '../db';
import { withTestDocumentRooms } from '../test-document-room';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { instantiate } from './dispatch-probe';
import { ROUTE_MANIFEST } from './manifest';

// What a connection's key may delete (docs/specs/015-api/public-api-and-tokens.md §3.4 "What a connection may delete"):
// walked from the manifest, which route-parity.test.ts pins to the real dispatch, so a new DELETE is refused to it
// until somebody allows it. The keys are minted by the product's own two routes over real rows.

vi.mock('../auth/session-token', () => ({
  getAccountSession: async () => ({
    accountId: 'acct_ann',
    email: null,
    emailVerified: false,
    authTime: null,
  }),
}));
vi.mock('../auth/account-gate', () => ({ requireAccount: async () => null }));

import worker from '../index';

/** All that a connection may delete: a document into the Trash, what a document holds, a folder, and its own key. */
const ALLOWED = [
  'DELETE /documents/{id}',
  'DELETE /documents/{id}/items/{itemId}',
  'DELETE /documents/{id}/items/{itemId}/comments/{commentId}',
  'DELETE /documents/{id}/sheets/{sheetId}',
  'DELETE /documents/{id}/tabs/{tabId}',
  'DELETE /documents/{id}/tabs/{tabId}/comments/{commentId}',
  'DELETE /documents/{id}/tabs/{tabId}/form-link',
  'DELETE /documents/{id}/tabs/{tabId}/presence',
  'DELETE /documents/{id}/workbook/link',
  'DELETE /documents/{id}/workbook/sheets/{sheetId}',
  'DELETE /folders/{id}',
  'DELETE /tokens/current',
];
const REFUSED = { status: 403, error: 'connection_cannot_delete' };
const FRAME = `${WORKBENCH_SESSION_PREFIX}${'s'.repeat(43)}`;

let db: SqliteD1;

async function ask(
  bearer: string,
  method: string,
  path: string,
  { headers, body }: { headers?: Record<string, string>; body?: unknown } = {},
) {
  const jobs: Promise<unknown>[] = [];
  const res = await worker.fetch(
    new Request(`https://api.test/api${path}`, {
      method,
      headers: { Authorization: `Bearer ${bearer}`, ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    db.env,
    {
      waitUntil: (job: Promise<unknown>) => void jobs.push(job),
      passThroughOnException: () => {},
    } as unknown as ExecutionContext,
  );
  await Promise.allSettled(jobs);
  const text = await res.text();
  const parsed = (text ? JSON.parse(text) : {}) as { error?: string; token?: string };
  return { status: res.status, error: parsed.error, token: parsed.token };
}

const minted = async (path: string) =>
  (await ask('a-session', 'POST', path, { body: { name: 'Mine', clientName: 'Settings' } })).token!;
const connectionKey = () => minted('/oauth/exchange');
const handMadeKey = () => minted('/tokens');

const documentState = (id: string) => {
  const row = db.sql.prepare('SELECT trashed_at FROM documents WHERE id = ?').get(id) as
    { trashed_at: number | null } | undefined;
  if (!row) return 'gone';
  return row.trashed_at === null ? 'live' : 'in the Trash';
};
const folderCount = () =>
  (db.sql.prepare('SELECT COUNT(*) AS n FROM folders').get() as { n: number }).n;

/** The editor in a workbench's frame, opened with the given token and approved for the whole workspace. */
async function openFrame(token: string) {
  const { id } = db.sql.prepare('SELECT id FROM api_tokens').get() as { id: string };
  expect(token).toMatch(/^livedoc_/);
  db.sql.exec(`
    INSERT INTO workbench_pairings (id, owner_id, token_id, origin, scope, name, created_at)
      VALUES ('pair1', 'acct_ann', '${id}', 'https://workbench.test', 'workspace', NULL, 1);
    INSERT INTO workbench_sessions
        (id, secret_hash, owner_id, token_id, pairing_id, scope, origin, role, created_at, expires_at)
      VALUES ('session1', '${await hashWorkbenchSecret(FRAME)}', 'acct_ann', '${id}', 'pair1', 'workspace',
              'https://workbench.test', 'edit', 1, ${Date.now() + 1e6});`);
}

beforeEach(() => {
  for (const level of ['info', 'log', 'warn', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => undefined);
  db = sqliteD1();
  withTestDocumentRooms(db.env);
  db.sql.exec(`
    INSERT INTO teams (id, name, created_at, updated_at) VALUES ('team1', 'Team', 1, 1);
    INSERT INTO team_members (id, team_id, user_id, role, status, created_at, updated_at)
      VALUES ('m1', 'team1', 'acct_ann', 'admin', 'joined', 1, 1);
    INSERT INTO documents (id, owner_id, team_id, name, shareable, saved_at, created_at, trashed_at) VALUES
      ('live', 'acct_ann', NULL, 'Live', 0, 1, 1, NULL),
      ('binned', 'acct_ann', NULL, 'Binned', 0, 1, 1, ${Date.now()}),
      ('team-binned', 'acct_ann', 'team1', 'Team binned', 0, 1, 1, ${Date.now()});
    INSERT INTO folders (id, owner_id, name, created_at, updated_at) VALUES ('folder1', 'acct_ann', 'Clients', 1, 1);`);
});

describe('the key of an approved connection', () => {
  it('is refused every published delete that is not on its list', async () => {
    const key = await connectionKey();
    const deletes = ROUTE_MANIFEST.filter((route) => route.method === 'DELETE');

    const allowed: string[] = [];
    for (const { path } of deletes) {
      if (path === '/tokens/current') continue;
      const { status, error } = await ask(key, 'DELETE', `/${instantiate(path).join('/')}`);
      if (status !== REFUSED.status || error !== REFUSED.error) allowed.push(`DELETE ${path}`);
    }
    if ((await ask(key, 'DELETE', '/tokens/current')).status === 204)
      allowed.push('DELETE /tokens/current');

    expect(deletes.length).toBeGreaterThan(30);
    expect(allowed.sort()).toEqual(ALLOWED);
  });

  // docs/specs/013-workspace/folders.md "Deleting a folder": what it held moves up, so nothing ends with it.
  it('deletes a folder, and its document stays', async () => {
    db.sql.exec("UPDATE documents SET folder_id = 'folder1' WHERE id = 'live'");
    expect((await ask(await connectionKey(), 'DELETE', '/folders/folder1')).status).toBe(204);
    expect([folderCount(), documentState('live')]).toEqual([0, 'live']);
  });

  it('moves a document to the Trash', async () => {
    const answer = await ask(await connectionKey(), 'DELETE', '/documents/live');
    expect(answer.status).toBe(204);
    expect(documentState('live')).toBe('in the Trash');
  });

  it.each([
    ['past the Trash', 'live', '/documents/live?permanent=true', {}],
    [
      'past the Trash, the word said twice',
      'live',
      '/documents/live?permanent=&permanent=true',
      {},
    ],
    ['past the Trash, by the older address', 'live', '/diagrams/live?permanent=true', {}],
    [
      'past the Trash, as taken offline',
      'live',
      '/documents/live',
      { [DOCUMENT_CONVERSION_HEADER]: 'offline' },
    ],
    ['out of the Trash, by its document', 'binned', '/documents/binned?permanent=true', {}],
    ['out of the Trash', 'binned', '/trash/binned', {}],
    ['with the whole Trash', 'binned', '/trash', {}],
    ["with a team's whole Trash", 'team-binned', '/trash?team=team1', {}],
  ])('never deletes a document %s', async (_, id, path, headers) => {
    const before = documentState(id);
    const { status, error } = await ask(await connectionKey(), 'DELETE', path, { headers });
    expect({ status, error, state: documentState(id) }).toEqual({ ...REFUSED, state: before });
  });

  it('looks into the Trash and takes a document out of it', async () => {
    const key = await connectionKey();
    expect((await ask(key, 'GET', '/trash')).status).toBe(200);
    expect((await ask(key, 'POST', '/trash/binned/restore')).status).toBe(200);
    expect(documentState('binned')).toBe('live');
  });

  it('stays one whatever the client called itself, and when nobody said who made it', async () => {
    const unsaid = await mintApiToken(db.env, { ownerId: 'acct_ann', name: 'Mine' } as never);
    for (const key of [await connectionKey(), unsaid!.secret])
      expect(await ask(key, 'DELETE', '/trash/binned')).toMatchObject(REFUSED);
    expect(documentState('binned')).toBe('in the Trash');
  });
});

describe('a token made by hand in Settings', () => {
  it.each([
    ['live', '/documents/live?permanent=true'],
    ['binned', '/trash/binned'],
    ['binned', '/trash'],
    ['team-binned', '/trash?team=team1'],
  ])('deletes the document %s for good (%s)', async (id, path) => {
    const { status } = await ask(await handMadeKey(), 'DELETE', path);
    expect(status).toBeLessThan(300);
    expect(documentState(id)).toBe('gone');
  });

  it('makes a delete that no connection may', async () => {
    expect((await ask(await handMadeKey(), 'DELETE', '/favourites/live')).status).toBe(204);
    expect(await ask(await connectionKey(), 'DELETE', '/favourites/live')).toMatchObject(REFUSED);
  });
});

// docs/specs/013-workspace/workbench-embeds.md "Never more than the token": the person approved the frame to move,
// share and trash what the workspace holds, never to delete a document for good.
describe('a workbench frame', () => {
  it('opened by a connection deletes a folder, and never a document for good', async () => {
    await openFrame(await connectionKey());
    const purges = [
      '/documents/live?permanent=true',
      '/trash/binned',
      '/trash',
      '/trash?team=team1',
    ];
    for (const path of purges) expect(await ask(FRAME, 'DELETE', path)).toMatchObject(REFUSED);
    expect(
      await ask(FRAME, 'DELETE', '/documents/live', {
        headers: { [DOCUMENT_CONVERSION_HEADER]: 'offline' },
      }),
    ).toMatchObject(REFUSED);
    expect(['live', 'binned', 'team-binned'].map(documentState)).toEqual([
      'live',
      'in the Trash',
      'in the Trash',
    ]);
    expect((await ask(FRAME, 'DELETE', '/documents/live')).status).toBe(204);
    expect((await ask(FRAME, 'DELETE', '/folders/folder1')).status).toBe(204);
  });

  it('opened by a token made by hand deletes for good, as the Explorer does', async () => {
    await openFrame(await handMadeKey());
    expect((await ask(FRAME, 'DELETE', '/trash/binned')).status).toBe(204);
    expect(documentState('binned')).toBe('gone');
  });
});
