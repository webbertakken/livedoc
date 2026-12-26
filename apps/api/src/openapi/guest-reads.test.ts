import { beforeEach, describe, expect, it, vi } from 'vitest';
import { itemPersonId } from '@livedoc/items';
import { recordSharedAccess } from '../db/shared';
import { upsertTab } from '../db/tabs';
import { withTestDocumentRooms } from '../test-document-room';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import {
  recordActionAssigned,
  recordActionCompleted,
  recordCommentAdded,
  recordCommentResolved,
  recordDocumentCreated,
  recordDocumentEdited,
} from '../timeline/document-events';
import { ROUTE_MANIFEST } from './manifest';

// What a reader who only holds a share link is told of the people in the document
// (docs/specs/014-identity/profile-picture.md §5, §6). Every published read is walked over real rows with an account id
// and a picture planted in each place one is stored, so a new read that hands one out fails here without a test of its
// own.

const { caller } = vi.hoisted(() => ({ caller: { account: null as string | null } }));
vi.mock('../auth/session-token', () => ({
  getAccountSession: async () =>
    caller.account && {
      accountId: caller.account,
      email: null,
      emailVerified: false,
      authTime: null,
    },
}));
vi.mock('../auth/account-gate', () => ({ requireAccount: async () => null }));

import worker from '../index';

const GUEST = 'guest-of-ben';
const SIGNED_IN = 'acct_reader';
const CODE = 'VIEWCODE000001';

/** Everybody else in the document: two accounts with a picture, and a guest, whose id is their credential. */
const OTHERS = { owner: 'acct_owner', mate: 'acct_mate', guest: 'guest-of-cleo' };
/** In the address of every planted picture, and nowhere else. */
const PICTURE_MARK = '-in-person';
const pictureOf = (id: string) => `https://lh3.googleusercontent.com/a/${id}${PICTURE_MARK}=s96-c`;

let db: SqliteD1;

beforeEach(async () => {
  caller.account = null;
  for (const level of ['info', 'warn', 'error', 'log'] as const)
    vi.spyOn(console, level).mockImplementation(() => undefined);
  db = sqliteD1();
  withTestDocumentRooms(db.env);
  db.sql.exec(`
    INSERT INTO participants (id, name, color, created_at, picture_url)
      VALUES ('${OTHERS.owner}', 'Ann', '#336699', 1, '${pictureOf('ann')}'),
             ('${OTHERS.mate}', 'Mia', '#993366', 1, '${pictureOf('mia')}'),
             ('${OTHERS.guest}', 'Cleo', '#669933', 1, NULL),
             ('${SIGNED_IN}', 'Rob', '#663399', 1, NULL),
             ('${GUEST}', 'Ben', '#339966', 1, NULL);
    INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at)
      VALUES ('doc', '${OTHERS.owner}', 'Plans', 1, 1, 1);
    INSERT INTO share_links (code, document_id, role, created_at) VALUES ('${CODE}', 'doc', 'view', 1);
    INSERT INTO form_links (code, document_id, tab_id, open, created_at, responses)
      VALUES ('FORMCODE000001', 'doc', 'doc-t1', 1, 1, 0);`);
  for (const reader of [GUEST, SIGNED_IN])
    await recordSharedAccess(db.env, reader, 'doc', 'view', null, CODE);

  const comments = {
    comments: Object.values({ ...OTHERS, reader: GUEST, signedIn: SIGNED_IN }).map((id, i) => ({
      id: `c${i}`,
      authorId: id,
      authorName: 'Somebody',
      authorColor: '#336699',
      text: `Comment ${i}`,
      createdAt: 5 + i,
    })),
    resolved: false,
  };
  const person = { id: await itemPersonId(OTHERS.owner), name: 'Ann', color: '#336699' };
  db.sql
    .prepare(
      `INSERT INTO items (document_id, id, type, item_key, rank, fields, rev, created_at, updated_at, created_by, updated_by)
       VALUES ('doc', 'i1', 'task', 1, 'a0', ?, 1, 1, 1, '{}', '{}')`,
    )
    .run(JSON.stringify({ title: 'Card', status: 'todo', assignee: person, comments }));
  const box = {
    id: 'box',
    type: 'shape',
    shape: 'square',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    label: 'Box',
  };
  const threads = { ...box, commentThread: comments };
  await upsertTab(db.env, 'doc', { id: 'doc-t1', name: 'One', elements: [threads] } as never, 0);
  const action = {
    id: 'a1',
    name: 'Do it',
    description: '',
    assignee: { userId: OTHERS.mate, name: 'Mia' },
    teamId: null,
    assignerId: OTHERS.owner,
    assignerName: 'Ann',
    status: 'open',
    createdAt: 5,
    updatedAt: 5,
  };
  const assigned = { ...box, id: 'box-2', action };
  await upsertTab(db.env, 'doc', { id: 'doc-t2', name: 'Two', elements: [assigned] } as never, 1);
  db.sql.exec(`
    INSERT INTO agent_changesets (id, document_id, tab_id, rev, base_rev, author_id, author_name, author_color, token_id,
      summary, fingerprints, added, changed, removed, created_tab, revert_of, created_at)
      VALUES ('set-1', 'doc', 'doc-t1', 2, 1, '${OTHERS.mate}', 'Mia', '#993366', 'token-of-mia', 'Tidied', '{}', 0, 1, 0, 0, NULL, 5);`);

  const plans = { id: 'doc', name: 'Plans', ownerId: OTHERS.owner, teamId: null };
  await recordDocumentCreated(db.env, plans, OTHERS.owner, { markUsed: true });
  for (const [name, id] of Object.entries(OTHERS)) {
    const comment = { id: `c-${name}`, text: 'Shall we?', authorName: 'Somebody', reply: false };
    const action = { id: `a-${name}`, name: 'Do it', assigneeId: id, assigneeName: 'Somebody' };
    await recordDocumentEdited(db.env, plans, id, 'person');
    await recordCommentAdded(db.env, plans, comment, id, 'person');
    await recordCommentResolved(db.env, plans, `doc:${name}`, 'Shall we?', id, 'person');
    await recordActionAssigned(db.env, plans, action, id, 'person');
    await recordActionCompleted(db.env, plans, action, id, 'person');
  }
});

/** The addresses a read template answers at, over the rows above. */
function addresses(template: string): string[] {
  if (template === '/home') return ['/home?tz=UTC'];
  // A reader's own feed, and the document's, which a share link opens.
  if (template === '/timeline') return ['/timeline', '/timeline?scope=document:doc'];
  // A person by name: their id is in the question, so only what the answer adds counts.
  if (template === '/participants/{id}')
    return Object.values(OTHERS).map((id) => `/participants/${id}`);
  const address = template
    .replace('/share/{code}', `/share/${CODE}`)
    .replace('/documents/{id}', '/documents/doc')
    .replace('{changesetId}', 'set-1');
  const tabs = address.includes('{tabId}') ? ['doc-t1', 'doc-t2'] : [''];
  return tabs.map((tab) => address.replace('{tabId}', tab).replace(/\{\w+\}/g, 'x'));
}

const reads = ROUTE_MANIFEST.filter(
  (route) => route.method === 'GET' && !route.path.endsWith('/ws'),
);

/** `<path>: <what>` for each picture, and each person's id, a read answers with. */
async function told(): Promise<string[]> {
  const headers = {
    'X-Share-Code': CODE,
    ...(caller.account ? { Authorization: 'Bearer a-session' } : { 'X-Owner-Id': GUEST }),
  };
  const out: string[] = [];
  for (const path of reads.flatMap((route) => addresses(route.path))) {
    const res = await worker.fetch(new Request(`https://api.test/api${path}`, { headers }), db.env);
    const said = (await res.text()) + JSON.stringify([...res.headers]);
    if (said.includes(PICTURE_MARK)) out.push(`${path}: a picture`);
    for (const [name, id] of Object.entries(OTHERS))
      if (!path.includes(id) && said.includes(id)) out.push(`${path}: the id of the ${name}`);
  }
  return out;
}

// An assigned action names its two people inside the tab's own content (docs/specs/012-collaboration/
// assigned-actions.md §2), which an Editor writes back whole.
const ASSIGNED = [
  '/documents/doc/tabs/doc-t2: the id of the owner',
  '/documents/doc/tabs/doc-t2: the id of the mate',
];

describe('what a share link tells of the people in the document', () => {
  it("is no picture, and no id but an assigned action's, for a reader who is not signed in", async () => {
    expect(await told()).toEqual(ASSIGNED);
  });

  it('is the pictures besides for a signed-in reader', async () => {
    caller.account = SIGNED_IN;
    expect(await told()).toEqual([
      ...ASSIGNED,
      '/documents/doc/tabs/doc-t1/comment-pictures: a picture',
      '/participants/acct_owner: a picture',
      '/participants/acct_mate: a picture',
      '/home?tz=UTC: a picture',
    ]);
  });
});
