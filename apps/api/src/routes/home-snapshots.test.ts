import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Element } from '@livedoc/document';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { recordTabSave } from '../timeline';
import { makeTestRouteContext } from './test-route-context';
import { handleDocuments } from './documents';

// What Recent activity needs from the stored events (docs/specs/013-workspace/timeline.md §4.3;
// docs/specs/013-workspace/explorer-home.md "Recent activity"): a comment says whether it replies,
// on both comment write paths, and an assignment names its assignee.

let db: SqliteD1;
let pending: Promise<unknown>[];
const DOC = { id: 'd1', name: 'Payments', ownerId: 'owner', teamId: null };

function shape(id: string, extra: Record<string, unknown> = {}): Element {
  return {
    id,
    type: 'shape',
    shape: 'rectangle',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    ...extra,
  } as unknown as Element;
}
const comment = (id: string) => ({
  id,
  text: `text ${id}`,
  createdAt: 1,
  authorName: 'Priya',
  authorColor: '#000',
});

function snapshots(eventType: string): Record<string, unknown>[] {
  return (
    db.sql
      .prepare(
        'SELECT source_id, snapshot FROM timeline_events WHERE event_type = ? ORDER BY source_id',
      )
      .all(eventType) as { source_id: string; snapshot: string }[]
  ).map((r) => ({ ...(JSON.parse(r.snapshot) as Record<string, unknown>), id: r.source_id }));
}

beforeEach(() => {
  db = sqliteD1();
  pending = [];
  db.sql.exec(`
    INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at)
      VALUES ('d1', 'owner', 'Payments', 1, 1, 1);
    INSERT INTO tabs (id, name, data, updated_at) VALUES ('t1', 'Tab 1', '{"elements":[]}', 1);
    INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES ('d1', 't1', 0, 1);
    INSERT INTO share_links (code, document_id, role, level, tab_id, created_at)
      VALUES ('CODE', 'd1', 'view', 'participate', NULL, 1);
  `);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the tab save', () => {
  it('marks a reply, and leaves a thread-starting comment unmarked', async () => {
    const prev = [shape('a', { commentThread: { comments: [comment('c1')] } })];
    const next = [
      shape('a', { commentThread: { comments: [comment('c1'), comment('c2')] } }),
      shape('b', { commentThread: { comments: [comment('c3')] } }),
    ];
    await recordTabSave(db.env, DOC, 'priya', next, prev, 'person');
    expect(snapshots('comment_added')).toEqual([
      expect.objectContaining({ id: 'c2', reply: true }),
      expect.objectContaining({ id: 'c3', reply: false }),
    ]);
  });

  it("names an assignment's assignee", async () => {
    const action = {
      id: 'act1',
      name: 'Fix',
      status: 'open',
      assignee: { userId: 'me', name: 'Me' },
    };
    await recordTabSave(db.env, DOC, 'priya', [shape('a', { action })], [shape('a')], 'person');
    expect(snapshots('action_assigned')).toEqual([
      expect.objectContaining({ id: 'act1', assigneeId: 'me', actionName: 'Fix' }),
    ]);
  });
});

// docs/specs/013-workspace/timeline.md §1 `via`, §4.2: every event of a save says how it was written, and an agent's
// day of edits is its own row beside the person's.
describe("the tab save's via", () => {
  it("stamps an agent's save automation on every event, and gives its edits a day of their own", async () => {
    const action = {
      id: 'act1',
      name: 'Fix',
      status: 'open',
      assignee: { userId: 'me', name: 'Me' },
    };
    const next = [shape('a', { action, commentThread: { comments: [comment('c1')] } })];
    await recordTabSave(db.env, DOC, 'priya', next, [shape('a')], 'automation');
    await recordTabSave(db.env, DOC, 'priya', next, next, 'person');
    expect(snapshots('comment_added').map((s) => s.via)).toEqual(['automation']);
    expect(snapshots('action_assigned').map((s) => s.via)).toEqual(['automation']);
    const edits = db.sql
      .prepare(
        "SELECT dedupe_key, json_extract(snapshot, '$.via') AS via FROM timeline_events WHERE event_type = 'document_edited' ORDER BY dedupe_key",
      )
      .all() as { dedupe_key: string; via: string }[];
    expect(edits.map((e) => e.via)).toEqual(['person', 'automation']);
    expect(edits[1]!.dedupe_key).toBe(`${edits[0]!.dedupe_key}:automation`);
  });
});

describe("the tab save's comment authors and deletions", () => {
  const by = (id: string, authorId?: string) => ({
    ...comment(id),
    ...(authorId ? { authorId } : {}),
  });
  const actors = () =>
    db.sql
      .prepare(
        "SELECT source_id, actor_id FROM timeline_events WHERE event_type = 'comment_added' ORDER BY source_id",
      )
      .all() as { source_id: string; actor_id: string | null }[];

  it("records the saver's own comment as theirs and a peer's as nobody's until its author claims it", async () => {
    // Priya's save carries her own c1 and Bea's c2, which reached her live (no author id yet).
    const withBoth = [shape('a', { commentThread: { comments: [by('c1', 'priya'), by('c2')] } })];
    await recordTabSave(db.env, DOC, 'priya', withBoth, [shape('a')], 'person');
    expect(actors()).toEqual([
      { source_id: 'c1', actor_id: 'priya' },
      { source_id: 'c2', actor_id: null },
    ]);

    // Bea's own save claims c2: the same row, now hers.
    const claimed = [
      shape('a', { commentThread: { comments: [by('c1', 'priya'), by('c2', 'bea')] } }),
    ];
    await recordTabSave(db.env, DOC, 'bea', claimed, withBoth, 'person');
    expect(actors()).toEqual([
      { source_id: 'c1', actor_id: 'priya' },
      { source_id: 'c2', actor_id: 'bea' },
    ]);
  });

  it('never credits a comment to an author id other than the saver', async () => {
    await recordTabSave(
      db.env,
      DOC,
      'priya',
      [shape('a', { commentThread: { comments: [by('c1', 'bea')] } })],
      [shape('a')],
      'person',
    );
    expect(actors()).toEqual([{ source_id: 'c1', actor_id: null }]);
  });

  it("deletes a dropped comment's events, and the resolved snippet of a thread it opened", async () => {
    const open = [
      shape('a', {
        commentThread: { resolved: false, comments: [by('c1', 'priya'), by('c2', 'priya')] },
      }),
      shape('b', { commentThread: { resolved: false, comments: [by('c3', 'priya')] } }),
    ];
    await recordTabSave(db.env, DOC, 'priya', open, [], 'person');
    const resolved = open.map((el) => ({
      ...el,
      commentThread: { ...(el as { commentThread: object }).commentThread, resolved: true },
    })) as Element[];
    await recordTabSave(db.env, DOC, 'priya', resolved, open, 'person');
    const rows = () =>
      (
        db.sql
          .prepare(
            `SELECT event_type, source_id FROM timeline_events
              WHERE event_type IN ('comment_added', 'comment_resolved') ORDER BY event_type, source_id`,
          )
          .all() as { event_type: string; source_id: string }[]
      ).map((r) => `${r.event_type}:${r.source_id}`);
    expect(rows()).toHaveLength(5);

    // c2 (a reply) deleted alone; element b deleted with its thread.
    const after = [
      shape('a', { commentThread: { resolved: true, comments: [by('c1', 'priya')] } }),
    ];
    await recordTabSave(db.env, DOC, 'priya', after, resolved, 'person');
    expect(rows()).toEqual(['comment_added:c1', 'comment_resolved:d1:a']);
  });
});

describe('the view-role comment', () => {
  async function post(elementId: string) {
    const res = await handleDocuments(
      makeTestRouteContext('POST', '/api/documents/d1/tabs/t1/comments', {
        env: db.env,
        owner: 'guest-visitor',
        headers: { 'X-Share-Code': 'CODE' },
        body: { elementId, text: 'hello' },
        waitUntil: (p) => void pending.push(p),
      }),
    );
    // The room relay has no room binding here; only the timeline emit matters.
    await Promise.allSettled(pending);
    return res;
  }

  it('marks a reply on a thread that already had a comment', async () => {
    db.sql.prepare("UPDATE tabs SET data = ?, rev = rev + 1 WHERE id = 't1'").run(
      JSON.stringify({
        elements: [shape('a'), shape('b', { commentThread: { comments: [comment('c1')] } })],
      }),
    );
    expect((await post('a')).status).toBe(201);
    expect((await post('b')).status).toBe(201);
    const replies = snapshots('comment_added').map((s) => s.reply);
    expect(replies.sort()).toEqual([false, true]);
  });
});
