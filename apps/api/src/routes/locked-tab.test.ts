import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { presetSetup } from '@livedoc/items';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { withTestDocumentRooms } from '../test-document-room';
import { makeTestRouteContext } from './test-route-context';
import { handleDocuments } from './documents';

// docs/specs/006-document/locked-tabs.md: what a locked tab refuses at every door of the api, and what it leaves.

let sql: SqliteD1;

const box = (label: string, over: object = {}) => ({
  id: 'e1',
  type: 'shape',
  shape: 'square',
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  label,
  ...over,
});
const board = (id: string) => ({
  ...box('', { id }),
  shape: 'plan-board',
  planBoard: presetSetup('kanban'),
});

const LOCKED_ANSWER = { error: 'element_locked', message: expect.stringContaining('unlock it') };

type Who = { code?: string; token?: boolean };

async function call(method: string, path: string, body?: unknown, who: Who = {}) {
  const res = await handleDocuments(
    makeTestRouteContext(method, `/api/documents/d1${path}`, {
      env: sql.env,
      owner: who.code ? 'visitor' : 'owner',
      ...(who.code ? { headers: { 'X-Share-Code': who.code } } : {}),
      ...(who.token ? { token: { id: 'tok-1' } } : {}),
      ...(body === undefined ? {} : { body }),
    }),
  );
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> };
}

type StoredTab = { elements: { label?: string; commentThread?: unknown }[]; locked?: boolean };
const stored = (id = 't1'): StoredTab | null => {
  const row = sql.sql.prepare('SELECT data FROM tabs WHERE id = ?').get(id);
  return row ? (JSON.parse(row.data as string) as StoredTab) : null;
};
const setTab = (id: string, data: object) =>
  sql.sql
    .prepare('UPDATE tabs SET data = ?, rev = rev + 1 WHERE id = ?')
    .run(JSON.stringify(data), id);

beforeEach(() => {
  sql = sqliteD1();
  withTestDocumentRooms(sql.env);
  sql.sql.exec(`
    INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at) VALUES ('d1', 'owner', 'Plan', 1, 1, 1);
    INSERT INTO participants (id, name, color, created_at) VALUES ('owner', 'Ann', '#3b82f6', 1);
    INSERT INTO tabs (id, name, data, updated_at) VALUES ('t1', 'Agreed', '{}', 1), ('t2', 'Free', '{"elements":[]}', 1);
    INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES ('d1', 't1', 0, 1), ('d1', 't2', 1, 1);
    INSERT INTO share_links (code, document_id, role, level, tab_id, created_at) VALUES
      ('PART', 'd1', 'view', 'participate', NULL, 1),
      ('EDIT', 'd1', 'edit', NULL, NULL, 1),
      ('TAB1', 'd1', 'edit', NULL, 't1', 1);
  `);
  setTab('t1', { elements: [box('100 euro')], locked: true });
  for (const level of ['info', 'warn', 'log', 'debug'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('deleting a locked tab', () => {
  it.each<[string, Who]>([
    ['its owner', {}],
    ['a token', { token: true }],
    ['an edit link', { code: 'EDIT' }],
  ])('is refused for %s, with the words of a changeset', async (_who, who) => {
    const res = await call('DELETE', '/tabs/t1', undefined, who);
    expect(res).toMatchObject({ status: 422, body: LOCKED_ANSWER });
    const changeset = await call('POST', '/tabs/t1/changesets', {
      operations: [{ op: 'set', target: 'e1', fields: { label: 'x' } }],
    });
    expect(res.body.error).toBe(changeset.body.error);
    expect(res.body.text).toBe(changeset.body.text);
    expect(stored()?.elements[0]?.label).toBe('100 euro');
  });

  it('works once the tab is unlocked', async () => {
    setTab('t1', { elements: [box('100 euro')] });
    expect((await call('DELETE', '/tabs/t1')).status).toBe(204);
    expect(stored()).toBeNull();
  });
});

describe('reverting a changeset on a tab locked since', () => {
  it('is refused, the tab as it was', async () => {
    setTab('t1', { elements: [box('100 euro')] });
    const made = await call('POST', '/tabs/t1/changesets', {
      operations: [{ op: 'set', target: 'e1', fields: { label: '200 euro' } }],
    });
    const { id } = made.body.changeset as { id: string };
    setTab('t1', { ...stored(), locked: true });
    expect(await call('POST', `/changesets/${id}/revert`, {})).toMatchObject({
      status: 422,
      body: LOCKED_ANSWER,
    });
    expect(stored()?.elements[0]?.label).toBe('200 euro');
  });
});

describe('a visitor of one tab', () => {
  const save = (tab: object, path = '/tabs/t1') =>
    call('PUT', path, { id: 't1', name: 'Agreed', ...tab }, { code: 'TAB1' });

  it('neither unlocks it nor changes it while it is locked', async () => {
    const res = await save({ elements: [box('900 euro')], locked: false });
    expect(res.status).toBe(200);
    expect(stored()).toEqual({ elements: [box('100 euro')], locked: true });
  });

  it('adds no element to it and takes none away', async () => {
    await save({ elements: [box('x', { id: 'e9' })], locked: true });
    expect(stored()?.elements).toEqual([box('100 euro')]);
  });

  it('still comments on it, as everyone does on a locked tab', async () => {
    const comment = {
      id: 'c1',
      text: 'Agreed?',
      createdAt: 1,
      authorName: 'V',
      authorColor: '#000000',
    };
    await save({
      elements: [box('900 euro', { commentThread: { comments: [comment] } })],
      locked: true,
    });
    expect(stored()?.elements[0]).toMatchObject({
      label: '100 euro',
      commentThread: { comments: [{ text: 'Agreed?' }] },
    });
  });

  it('does not lock it', async () => {
    setTab('t1', { elements: [box('100 euro')] });
    await save({ elements: [box('110 euro')], locked: true });
    expect(stored()).toEqual({ elements: [box('110 euro')] });
  });
});

describe('a card on a locked board', () => {
  let card: string;
  beforeEach(async () => {
    setTab('t1', { elements: [board('b1')], locked: true });
    const made = await call('POST', '/items', { type: 'task', fields: { title: 'One' } });
    card = (made.body.item as { id: string }).id;
  });
  const change = (who: Who, path = `/items/${card}`) =>
    call('POST', path, { fields: { title: 'Two' } }, who);

  it('is changed and made by no Participant', async () => {
    expect(await change({ code: 'PART' })).toMatchObject({ status: 422, body: LOCKED_ANSWER });
    const made = { type: 'task', fields: { title: 'New' } };
    expect(await call('POST', '/items', made, { code: 'PART' })).toMatchObject({
      status: 422,
      body: LOCKED_ANSWER,
    });
    expect(
      await call(
        'POST',
        '/items/patches',
        { items: [{ id: card, fields: { title: 'Two' } }] },
        { code: 'PART' },
      ),
    ).toMatchObject({ status: 422, body: LOCKED_ANSWER });
  });

  it('is changed by a Participant where another tab that shows it is unlocked', async () => {
    setTab('t2', { elements: [board('b2')] });
    expect((await change({ code: 'PART' })).status).toBe(200);
  });

  it('is changed by a Participant where no tab with a lock shows it', async () => {
    setTab('t1', { elements: [], locked: true });
    expect((await change({ code: 'PART' })).status).toBe(200);
  });

  it('is commented on by a Participant and by a visitor of the tab', async () => {
    const say = (who: Who, query = '') =>
      call('POST', `/items/${card}/comments${query}`, { text: 'Hm' }, who);
    expect((await say({ code: 'PART' })).status).toBeLessThan(300);
    expect((await say({ code: 'TAB1' }, '?tabId=t1')).status).toBeLessThan(300);
  });

  it('is changed by no visitor of that tab', async () => {
    expect(await change({ code: 'TAB1' }, `/items/${card}?tabId=t1`)).toMatchObject({
      status: 422,
      body: LOCKED_ANSWER,
    });
  });

  it('is changed by an Editor, whose card it is on every tab', async () => {
    expect((await change({ code: 'EDIT' })).status).toBe(200);
  });
});

describe('a Sheet on a locked tab', () => {
  let sheet: { id: string; layout: { rows: string[]; cols: string[] } };
  const write = (body: object, who: Who = {}) =>
    call('POST', `/sheets/${sheet.id}/writes`, body, who);
  const cell = () => ({
    write: {
      kind: 'cells',
      cells: [{ r: sheet.layout.rows[0]!, c: sheet.layout.cols[0]!, i: { s: '900' } }],
    },
  });
  beforeEach(async () => {
    setTab('t1', { elements: [] });
    const made = await call('POST', '/sheets', { id: 'sheetA00', tabId: 't1', title: 'Costs' });
    sheet = made.body.sheet as typeof sheet;
    expect((await write(cell())).status).toBe(200);
    setTab('t1', { elements: [], locked: true });
  });

  it.each<[string, Who]>([
    ['its owner', {}],
    ['a Participant', { code: 'PART' }],
  ])('takes no cell from %s', async (_who, who) => {
    expect(await write(cell(), who)).toMatchObject({ status: 422, body: LOCKED_ANSWER });
  });

  it('still takes a title, which names its tab', async () => {
    expect((await write({ write: { kind: 'title', title: 'Agreed costs' } })).status).toBe(200);
  });

  it('is not deleted', async () => {
    expect(await call('DELETE', '/sheets/sheetA00')).toMatchObject({
      status: 422,
      body: LOCKED_ANSWER,
    });
  });
});

describe('a drawing of a locked text document', () => {
  beforeEach(() => {
    setTab('t1', { kind: 'text-document', elements: [], locked: true });
    setTab('t2', { elements: [box('Plan')], drawingOf: 't1' });
    sql.sql.exec("UPDATE tabs SET drawing_of = 't1', rev = rev + 1 WHERE id = 't2'");
  });

  it('is locked with it: neither deleted nor changed by a changeset, nor by a visitor of the tab', async () => {
    expect(await call('DELETE', '/tabs/t2')).toMatchObject({ status: 422, body: LOCKED_ANSWER });
    expect(
      await call('POST', '/tabs/t2/changesets', {
        operations: [{ op: 'set', target: 'e1', fields: { label: 'x' } }],
      }),
    ).toMatchObject({ status: 422, body: LOCKED_ANSWER });
    await call(
      'PUT',
      '/tabs/t2',
      { id: 't2', name: 'Free', drawingOf: 't1', elements: [box('Other')] },
      { code: 'TAB1' },
    );
    expect(stored('t2')?.elements[0]?.label).toBe('Plan');
  });
});
