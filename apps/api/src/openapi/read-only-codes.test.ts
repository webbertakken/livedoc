import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TEAM_RECENT_INCLUDE, type SharedWithItem } from '@livedoc/api-schema';
import { itemPersonId } from '@livedoc/items';
import { hashSharePassword } from '../auth/share-password-hash';
import { visitHandle } from '../auth/read-only-caller';
import type { WorkbenchContext } from '../routes/context';
import { upsertTab } from '../db/tabs';
import { withTestDocumentRooms } from '../test-document-room';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { ROUTE_MANIFEST } from './manifest';

// A caller that may only read is told no code that gives more than reading (docs/specs/015-api/public-api-and-tokens.md
// §3.4). Every published read is walked over real rows with a secret planted in each place one is stored, so a new
// read that hands one out fails here without a test of its own.

const { caller } = vi.hoisted(() => ({
  caller: { readOnly: true, workbench: null as WorkbenchContext | null },
}));
vi.mock('../db', async (original) => ({
  ...(await original<typeof import('../db')>()),
  resolveApiToken: async () => ({
    ownerId: 'acct_owner',
    tokenId: 'tok-1',
    readOnly: caller.readOnly,
  }),
}));
vi.mock('../auth/workbench-session', async (original) => ({
  ...(await original<typeof import('../auth/workbench-session')>()),
  resolveWorkbenchSession: async () => ({ ok: true, workbench: caller.workbench }),
}));
vi.mock('../auth/session-token', () => ({
  getAccountSession: async () => ({
    accountId: 'acct_owner',
    email: null,
    emailVerified: false,
    authTime: null,
  }),
}));
vi.mock('../auth/account-gate', () => ({ requireAccount: async () => null }));

import worker from '../index';

const TOKEN = { Authorization: `Bearer livedoc_${'a'.repeat(40)}` };
const FRAME = { Authorization: `Bearer lvw_${'a'.repeat(43)}` };
const SESSION = { Authorization: 'Bearer a-session' };

const frame = (level: 'view' | 'edit'): WorkbenchContext => ({
  sessionId: 'session-1',
  ownerId: 'acct_owner',
  tokenId: 'tok-1',
  pairingId: 'pair-1',
  tabId: null,
  origin: 'https://127.0.0.1:5175',
  level,
  expiresAt: Date.now() + 1e9,
  connection: false,
  scope: 'workspace',
  documentId: null,
  folderId: null,
});

/** Every secret in storage, by what it opens. */
const PLANTED = {
  ownEdit: 'OWNEDITCODE001',
  ownView: 'OWNVIEWCODE001',
  teamEdit: 'TEAMEDITCODE01',
  sharedEdit: 'SHAREDEDIT0001',
  sharedTab: 'SHAREDTABCODE1',
  sharedView: 'SHAREDVIEWCODE',
  form: 'FORMCODE000001',
  teamInviteLink: 'team-invite-link-token',
  memberInvite: 'member-invite-token',
};
const FAR = Date.now() + 1e10;

let db: SqliteD1;

beforeEach(async () => {
  caller.readOnly = true;
  caller.workbench = null;
  for (const level of ['info', 'warn', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => undefined);
  db = sqliteD1();
  withTestDocumentRooms(db.env);
  db.sql.exec(`
    INSERT INTO teams (id, name, created_at, updated_at, invite_link_token, invite_link_expires_at)
      VALUES ('team1', 'Team', 1, 1, '${PLANTED.teamInviteLink}', ${FAR});
    INSERT INTO team_members (id, team_id, user_id, email, role, status, created_at, updated_at, invite_token)
      VALUES ('m1', 'team1', 'acct_owner', NULL, 'admin', 'joined', 1, 1, NULL),
             ('m2', 'team1', NULL, 'new@example.com', 'member', 'invited', 1, 1, '${PLANTED.memberInvite}');
    INSERT INTO documents (id, owner_id, team_id, name, shareable, saved_at, created_at)
      VALUES ('own', 'acct_owner', NULL, 'Own', 1, 1, 1),
             ('team', 'acct_mate', 'team1', 'Team', 1, 1, 1),
             ('shared', 'acct_other', NULL, 'Shared', 1, 1, 1),
             ('scoped', 'acct_other', NULL, 'Scoped', 1, 1, 1),
             ('viewed', 'acct_other', NULL, 'Viewed', 1, 1, 1);
    INSERT INTO share_links (code, document_id, role, created_at, tab_id)
      VALUES ('${PLANTED.ownEdit}', 'own', 'edit', 1, NULL),
             ('${PLANTED.ownView}', 'own', 'view', 2, NULL),
             ('${PLANTED.teamEdit}', 'team', 'edit', 1, NULL),
             ('${PLANTED.sharedEdit}', 'shared', 'edit', 1, NULL),
             ('${PLANTED.sharedTab}', 'scoped', 'edit', 1, 'scoped-t1'),
             ('${PLANTED.sharedView}', 'viewed', 'view', 1, NULL);
    INSERT INTO shared_with (owner_id, document_id, role, last_seen, tab_id, share_code)
      VALUES ('acct_owner', 'shared', 'edit', 1, NULL, '${PLANTED.sharedEdit}'),
             ('acct_owner', 'scoped', 'edit', 1, 'scoped-t1', '${PLANTED.sharedTab}'),
             ('acct_owner', 'viewed', 'view', 1, NULL, '${PLANTED.sharedView}');
    INSERT INTO form_links (code, document_id, tab_id, open, created_at, responses)
      VALUES ('${PLANTED.form}', 'own', 'own-t1', 1, 1, 0);`);
  // Rows that put the shared document on Home and in the Inbox: an open, an edit, an action and threads of the owner's.
  const now = Date.now();
  db.sql.exec(`
    INSERT INTO document_opens
      (owner_id, document_id, last_opened_at, last_open_day)
      VALUES ('acct_owner', 'shared', ${now}, '2027-01-01');
    INSERT INTO timeline_events
      (id, actor_id, source_type, source_id, event_type, title, description, occurred_at, snapshot, created_at)
      VALUES ('e1', 'acct_other', 'document', 'shared', 'document_edited', 'Edited', 'x', ${now - 1000}, '{}', 1);
    INSERT INTO timeline_event_scopes (event_id, scope_type, scope_id, added_at)
      VALUES ('e1', 'document', 'shared', 1);`);
  const comments = {
    comments: [
      {
        id: 'c',
        authorId: 'acct_owner',
        authorName: 'O',
        authorColor: '#336699',
        text: 'Hi',
        createdAt: 5,
      },
    ],
    resolved: false,
  };
  const box = (id: string) => ({
    id,
    type: 'shape',
    shape: 'action-card',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    label: 'Box',
    comments,
    actions: [
      {
        id: 'a1',
        name: 'Do it',
        description: '',
        assignee: { userId: 'acct_owner', name: 'O' },
        teamId: null,
        assignerId: 'acct_other',
        assignerName: 'P',
        status: 'open',
        createdAt: 5,
        updatedAt: 5,
      },
    ],
  });
  const person = { id: await itemPersonId('acct_owner'), name: 'O', color: '#336699' };
  db.sql
    .prepare(
      `INSERT INTO items (document_id, id, type, item_key, rank, fields, rev, created_at, updated_at, created_by, updated_by)
       VALUES ('shared', 'i1', 'task', 1, 'a0', ?, 1, 1, 1, '{}', '{}')`,
    )
    .run(JSON.stringify({ title: 'Card', status: 'todo', assignee: person, comments }));
  for (const id of ['own', 'team', 'shared', 'scoped', 'viewed'])
    for (const [order, tab] of ['t1', 't2'].entries())
      await upsertTab(
        db.env,
        id,
        { id: `${id}-${tab}`, name: tab, elements: [box(`${id}-${tab}-e`)] } as never,
        order,
      );
});

const VISITED = ['shared', 'scoped', 'viewed'];
const DOCUMENTS = ['own', 'team', ...VISITED];

/** The addresses a read template answers at, over the rows above. */
function addresses(template: string): string[] {
  if (template.startsWith('/documents/{id}'))
    return DOCUMENTS.map((id) =>
      template
        .replace('{id}', id)
        .replace('{tabId}', `${id}-t1`)
        .replace(/\{\w+\}/g, 'x'),
    );
  // The variants a query asks for.
  if (template === '/documents') return [template, `${template}?include=${TEAM_RECENT_INCLUDE}`];
  if (template === '/home') return ['/home?tz=UTC'];
  if (template === '/share/{code}') return DOCUMENTS.map((id) => `/share/${visitHandle(id)}`);
  if (template.startsWith('/teams/{id}')) return [template.replace('{id}', 'team1')];
  return [template.replace(/\{\w+\}/g, 'x')];
}

const reads = ROUTE_MANIFEST.filter(
  (route) => route.method === 'GET' && !route.path.endsWith('/ws'),
);

async function get(path: string, headers: Record<string, string>): Promise<Response> {
  return worker.fetch(new Request(`https://api.test/api${path}`, { headers }), db.env);
}

/** `<path>: <secret>` for each planted secret a read answers with. */
async function told(headers: Record<string, string>): Promise<string[]> {
  const out: string[] = [];
  for (const path of reads.flatMap((route) => addresses(route.path))) {
    // Asked as a reader of what is shared asks it, with the handle of their visit.
    const visited = VISITED.find((id) => path.startsWith(`/documents/${id}`));
    const handle: Record<string, string> = visited ? { 'X-Share-Code': visitHandle(visited) } : {};
    const res = await get(path, { ...headers, ...handle });
    const said = (await res.text()) + JSON.stringify([...res.headers]);
    for (const [name, secret] of Object.entries(PLANTED))
      if (said.includes(secret)) out.push(`${path}: ${name}`);
  }
  return out;
}

describe('the codes a read hands out', () => {
  it('are all found by the walk for a full token', async () => {
    caller.readOnly = false;
    expect(await told(TOKEN)).toMatchInlineSnapshot(`
      [
        "/documents: ownEdit",
        "/documents?include=team-recent: ownEdit",
        "/documents?include=team-recent: teamEdit",
        "/documents/own: ownEdit",
        "/documents/own/tabs/own-t1/form-link: form",
        "/documents/own/share: ownEdit",
        "/documents/own/share: ownView",
        "/documents/team/share: teamEdit",
        "/shared: sharedEdit",
        "/shared: sharedTab",
        "/shared: sharedView",
        "/activity: sharedEdit",
        "/activity: sharedTab",
        "/activity: sharedView",
        "/home?tz=UTC: sharedEdit",
        "/teams/team1/library: teamEdit",
      ]
    `);
  });

  it('are none for a read-only token', async () => {
    expect(await told(TOKEN)).toEqual([]);
  });

  it('are none for a view session of a workspace', async () => {
    caller.workbench = frame('view');
    expect(await told(FRAME)).toEqual([]);
  });
});

describe('a read-only caller and what is shared with its owner', () => {
  const callers = [
    ['a read-only token', TOKEN, null],
    ['a view session of a workspace', FRAME, frame('view')],
  ] as const;

  it.each(callers)('%s reads it with the handle it is told', async (_name, headers, workbench) => {
    caller.workbench = workbench;
    const { shared } = await (await get('/shared', headers)).json<{ shared: SharedWithItem[] }>();
    expect(shared.map((s) => [s.id, s.role]).sort()).toEqual([
      ['scoped', 'edit'],
      ['shared', 'edit'],
      ['viewed', 'view'],
    ]);
    for (const { id, shareCode } of shared) {
      const read = { ...headers, 'X-Share-Code': shareCode };
      expect((await get(`/documents/${id}`, read)).status, id).toBe(200);
      expect((await get(`/documents/${id}/tabs/${id}-t1`, read)).status, id).toBe(200);
      const link = await get(`/share/${shareCode}`, headers);
      expect((await link.json<{ document: { id: string } }>()).document.id).toBe(id);
    }
  });

  it('lets a view session join the room of a shared document, as a viewer', async () => {
    caller.workbench = frame('view');
    // The session's own rows, which the join records the room against.
    db.sql.exec(`
      INSERT INTO api_tokens (id, owner_id, token_hash, name, created_at, expires_at, revoked, read_only)
        VALUES ('tok-1', 'acct_owner', 'h1', 'Reader', 1, ${FAR}, 0, 1);
      INSERT INTO workbench_pairings (id, owner_id, token_id, origin, name, scope, created_at)
        VALUES ('pair-1', 'acct_owner', 'tok-1', 'https://127.0.0.1:5175', 'Acme', 'workspace', 1);
      INSERT INTO workbench_sessions
        (id, secret_hash, pairing_id, owner_id, token_id, scope, origin, role, expires_at, created_at)
        VALUES ('session-1', 'h', 'pair-1', 'acct_owner', 'tok-1', 'workspace', 'https://127.0.0.1:5175', 'view', ${FAR}, 1);`);
    const res = await worker.fetch(
      new Request('https://api.test/api/documents/shared/room-ticket', {
        method: 'POST',
        headers: { ...FRAME, 'X-Share-Code': visitHandle('shared') },
      }),
      db.env,
    );
    expect(res.ok).toBe(true);
    expect(await res.text()).not.toContain(PLANTED.sharedEdit);
    const ticket = db.sql.prepare('SELECT * FROM ws_tickets').get() as Record<string, unknown>;
    expect(ticket).toMatchObject({ share_code: PLANTED.sharedEdit });
    expect(ticket['level'] ?? ticket['role']).toBe('view');
  });

  it('keeps a handle to the one tab of the link behind it', async () => {
    const read = { ...TOKEN, 'X-Share-Code': visitHandle('scoped') };
    expect((await get('/documents/scoped/tabs/scoped-t2', read)).status).toBe(404);
    const { document } = await (
      await get('/documents/scoped', read)
    ).json<{ document: { tabs: { id: string; outOfScope?: true }[] } }>();
    expect(document.tabs.map((t) => t.outOfScope ?? false)).toEqual([false, true]);
  });

  it('asks a protected document for its password, as its code does', async () => {
    db.sql
      .prepare("UPDATE documents SET share_password = ? WHERE id = 'shared'")
      .run(await hashSharePassword('open sesame'));
    const path = `/share/${visitHandle('shared')}`;
    expect((await get(path, TOKEN)).status).toBe(401);
    const res = await get(path, { ...TOKEN, 'X-Share-Password': 'open sesame' });
    expect(res.status).toBe(200);
  });

  it('opens nothing once the link is revoked', async () => {
    db.sql.exec(`DELETE FROM share_links WHERE code = '${PLANTED.sharedEdit}'`);
    const read = { ...TOKEN, 'X-Share-Code': visitHandle('shared') };
    expect((await get('/documents/shared', read)).status).toBe(404);
    expect((await get(`/share/${visitHandle('shared')}`, TOKEN)).status).toBe(404);
  });
});

describe('what a read-only token was told, used without it', () => {
  const rename = (id: string, headers: Record<string, string>) =>
    worker.fetch(
      new Request(`https://api.test/api/documents/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ name: 'Renamed' }),
      }),
      db.env,
    );
  const nameOf = (id: string) =>
    (db.sql.prepare('SELECT name FROM documents WHERE id = ?').get(id) as { name: string }).name;

  it('changes no document of its owner', async () => {
    const { document } = await (
      await get('/documents/own', TOKEN)
    ).json<{ document: { shareCode: string | null } }>();
    expect(document.shareCode).toBeNull();
    const code = document.shareCode ?? visitHandle('own');
    expect((await rename('own', { 'X-Owner-Id': 'a-stranger', 'X-Share-Code': code })).status).toBe(
      403,
    );
    expect(nameOf('own')).toBe('Own');
  });

  it('changes no document shared with its owner', async () => {
    const { shared } = await (await get('/shared', TOKEN)).json<{ shared: SharedWithItem[] }>();
    for (const { id, shareCode } of shared) {
      const as = { 'X-Owner-Id': 'a-stranger', 'X-Share-Code': shareCode };
      expect((await rename(id, as)).status, id).toBe(403);
      expect((await get(`/share/${shareCode}`, { 'X-Owner-Id': 'a-stranger' })).status).toBe(404);
    }
    expect(nameOf('shared')).toBe('Shared');
  });

  it('opens for the person it was told of, signed in, as their own link does', async () => {
    const res = await rename('shared', { ...SESSION, 'X-Share-Code': visitHandle('shared') });
    expect(res.status).toBe(200);
    expect(nameOf('shared')).toBe('Renamed');
  });
});
