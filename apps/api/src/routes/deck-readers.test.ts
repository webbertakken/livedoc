import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOCUMENT_OPEN_HEADER } from '@livedoc/api-schema';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { handleDocuments } from './documents';
import { handleShare } from './share';
import { makeTestRouteContext } from './test-route-context';

// docs/specs/012-collaboration/presentation-mode.md "Who receives the notes": every door a document leaves by, for
// each access level. The deck's private parts are three marked strings, looked for in the whole answer.

const NOTE = 'Say this one slowly';
const BACKUP = 'Backup for the board';
const DECK = JSON.stringify({
  decks: [
    {
      slides: [
        { id: 's1', tabId: 't1', elementIds: ['e1'], name: 'Results', notes: NOTE, minutes: 4 },
        { id: 's2', tabId: 't1', elementIds: ['e1'], name: BACKUP, hidden: true, notes: NOTE },
      ],
    },
  ],
});
const FOR_AUDIENCE = {
  decks: [{ slides: [{ id: 's1', tabId: 't1', elementIds: ['e1'], name: 'Results' }] }],
};

let db: SqliteD1;

beforeEach(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  db = sqliteD1();
  db.sql
    .prepare(
      `INSERT INTO documents (id, owner_id, name, shareable, presentation, saved_at, created_at)
       VALUES ('d1', 'owner', 'Talk', 1, ?, 1, 1)`,
    )
    .run(DECK);
  db.sql.exec(`
    INSERT INTO tabs (id, name, data, updated_at) VALUES ('t1', 'One', '{"elements":[]}', 1);
    INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES ('d1', 't1', 0, 1);
    INSERT INTO share_links (code, document_id, role, level, created_at) VALUES ('EDIT', 'd1', 'edit', 'edit', 1);
    INSERT INTO share_links (code, document_id, role, level, created_at) VALUES ('PART', 'd1', 'view', 'participate', 2);
    INSERT INTO share_links (code, document_id, role, level, created_at) VALUES ('VIEW', 'd1', 'view', 'view', 3);
  `);
  await db.flush();
});

afterEach(() => vi.restoreAllMocks());

type Asked = { code?: string; owner?: string; headers?: Record<string, string>; body?: unknown };

function context(method: string, path: string, { code, owner, headers, body }: Asked) {
  return makeTestRouteContext(method, path, {
    env: db.env,
    owner: owner ?? 'visitor',
    body,
    headers: { ...(code ? { 'X-Share-Code': code } : {}), ...headers },
  });
}

const OPENING = { [DOCUMENT_OPEN_HEADER]: '1' };
const DOORS: Record<string, (asked: Asked) => Promise<Response>> = {
  'the document': (asked) => handleDocuments(context('GET', '/api/documents/d1', asked)),
  "the editor's open": (asked) =>
    handleDocuments(context('GET', '/api/documents/d1', { ...asked, headers: OPENING })),
  'the share link': (asked) => handleShare(context('GET', `/api/share/${asked.code}`, asked)),
  "the share link's open": (asked) =>
    handleShare(context('GET', `/api/share/${asked.code}`, { ...asked, headers: OPENING })),
};

async function deckFrom(res: Response) {
  expect(res.status).toBe(200);
  const text = await res.text();
  const { document } = JSON.parse(text) as { document: { presentation: string | null } };
  return { text, presentation: document.presentation };
}

describe.each(Object.entries(DOORS))('a deck through %s', (_, ask) => {
  it.each(['VIEW', 'PART'])(
    'leaves without notes, budgets and hidden slides on a %s link',
    async (code) => {
      const { text, presentation } = await deckFrom(await ask({ code }));

      expect(JSON.parse(presentation!)).toEqual(FOR_AUDIENCE);
      for (const kept of [NOTE, BACKUP, 'minutes']) expect(text).not.toContain(kept);
    },
  );

  it('leaves whole on an Editor link', async () => {
    const { presentation } = await deckFrom(await ask({ code: 'EDIT' }));

    expect(presentation).toBe(DECK);
  });
});

describe('a deck for those who need no link', () => {
  it('reaches its owner whole', async () => {
    const { presentation } = await deckFrom(await DOORS['the document']!({ owner: 'owner' }));

    expect(presentation).toBe(DECK);
  });

  it('reaches a joined team member whole', async () => {
    db.sql.exec(`
      INSERT INTO teams (id, name, created_at, updated_at) VALUES ('team', 'Design', 1, 1);
      INSERT INTO team_members (id, team_id, user_id, email, role, status, created_at, updated_at)
        VALUES ('m1', 'team', 'user_mate', 'mate@example.com', 'member', 'joined', 1, 1);
      UPDATE documents SET team_id = 'team' WHERE id = 'd1';
    `);
    const ctx = makeTestRouteContext('GET', '/api/documents/d1', {
      env: db.env,
      owner: 'user_mate',
      verifiedAccountId: 'user_mate',
    });

    const { presentation } = await deckFrom(await handleDocuments(ctx));

    expect(presentation).toBe(DECK);
  });
});

describe('writing a deck', () => {
  const put = (code: string) =>
    handleDocuments(
      context('PUT', '/api/documents/d1', {
        code,
        body: { presentation: JSON.stringify(FOR_AUDIENCE) },
      }),
    );

  it.each(['VIEW', 'PART'])('is refused on a %s link, and the notes stay', async (code) => {
    expect((await put(code)).status).toBe(403);
    const { presentation } = await deckFrom(await DOORS['the document']!({ owner: 'owner' }));
    expect(presentation).toBe(DECK);
  });

  it('answers an Editor with the deck they wrote', async () => {
    const body = { presentation: DECK };
    const res = await handleDocuments(context('PUT', '/api/documents/d1', { code: 'EDIT', body }));

    expect((await deckFrom(res)).presentation).toBe(DECK);
  });
});

describe('a copy taken through a link', () => {
  it.each(['VIEW', 'PART'])('holds no private part of the deck for a %s link', async (code) => {
    const res = await handleDocuments(
      context('POST', '/api/documents/d1/copy', { code, body: {} }),
    );
    expect(res.status).toBe(201);
    const { document } = await res.json<{ document: { id: string } }>();

    const read = await handleDocuments(context('GET', `/api/documents/${document.id}`, {}));

    const { text } = await deckFrom(read);
    for (const kept of [NOTE, BACKUP]) expect(text).not.toContain(kept);
  });
});
