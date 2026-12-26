import { describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { makeTestRouteContext } from './test-route-context';
import { handleDocuments } from './documents';
import type { SharedTabsSummary } from '@livedoc/api-schema';

// GET /api/documents/:id/shared-tabs: what the delete and Take Offline
// confirmations say about tabs that stay behind
// (docs/specs/006-document/tab-document-many-to-many.md, "Shared-tab notice").
// Answered for exactly the callers who may delete the document.

const T0 = 1_700_000_000_000;

function row(sql: DatabaseSync, table: string, values: Record<string, string | number | null>) {
  const cols = Object.keys(values);
  sql
    .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
    .run(...Object.values(values));
}

function liveDoc(sql: DatabaseSync, id: string, ownerId = 'owner', teamId: string | null = null) {
  row(sql, 'documents', {
    id,
    owner_id: ownerId,
    name: id,
    shareable: 0,
    team_id: teamId,
    saved_at: T0,
    created_at: T0,
  });
}

// A tab `holder` holds, which its room lists as shared with `others` (document-room/tab-shares.ts).
function tabIn(sql: DatabaseSync, tabId: string, holder: string, ...others: string[]) {
  row(sql, 'tabs', { id: tabId, name: tabId, data: '{"elements":[]}', updated_at: T0 });
  row(sql, 'document_tabs', { document_id: holder, tab_id: tabId, order_index: 0, added_at: T0 });
  for (const other of others) row(sql, 'tab_shares', { tab_id: tabId, document_id: other });
}

function get(db: SqliteD1, opts: Parameters<typeof makeTestRouteContext>[2] = {}) {
  return handleDocuments(
    makeTestRouteContext('GET', '/api/documents/A/shared-tabs', { env: db.env, ...opts }),
  );
}

describe('GET /api/documents/:id/shared-tabs', () => {
  it('counts the tabs also in other documents, and those documents', async () => {
    const db = sqliteD1();
    for (const id of ['A', 'B', 'C']) liveDoc(db.sql, id);
    tabIn(db.sql, 'glossary', 'A', 'B');
    tabIn(db.sql, 'timeline', 'A', 'B', 'C');
    tabIn(db.sql, 'solo', 'A');
    tabIn(db.sql, 'elsewhere', 'B', 'C');

    const res = await get(db, { owner: 'owner' });

    expect(res?.status).toBe(200);
    expect(await res.json()).toEqual({ sharedTabs: { tabs: 2, documents: 2, open: [] } });
  });

  it('answers zero for a document that shares nothing', async () => {
    const db = sqliteD1();
    liveDoc(db.sql, 'A');
    tabIn(db.sql, 'solo', 'A');

    const res = await get(db, { owner: 'owner' });

    expect(await res.json()).toEqual({ sharedTabs: { tabs: 0, documents: 0, open: [] } });
  });

  it("counts no document that is somebody else's by now", async () => {
    const db = sqliteD1();
    liveDoc(db.sql, 'A');
    liveDoc(db.sql, 'B', 'somebody');
    tabIn(db.sql, 'glossary', 'A', 'B');

    const res = await get(db, { owner: 'owner' });

    expect(await res.json()).toEqual({ sharedTabs: { tabs: 0, documents: 0, open: [] } });
  });

  // "Who else can open a tab": the places the owner's private document is not the only door to.
  describe('where somebody else can open one of its tabs', () => {
    const link = (db: SqliteD1, documentId: string, over: Record<string, string | number | null>) =>
      row(db.sql, 'share_links', {
        code: `code-${documentId}`,
        document_id: documentId,
        role: 'view',
        created_at: T0,
        ...over,
      });
    const open = async (db: SqliteD1) => {
      const res = await get(db, { owner: 'owner' });
      const { sharedTabs } = await res!.json<{ sharedTabs: SharedTabsSummary }>();
      return sharedTabs.open!.map((o) => [o.tabId, o.documentName, o.teamName, o.link]);
    };

    it('names a team document and one that a link opens, and no private one', async () => {
      const db = sqliteD1();
      row(db.sql, 'teams', { id: 'team', name: 'Design', created_at: T0, updated_at: T0 });
      liveDoc(db.sql, 'A');
      liveDoc(db.sql, 'In a team', 'owner', 'team');
      liveDoc(db.sql, 'Linked');
      liveDoc(db.sql, 'Private');
      link(db, 'Linked', {});
      tabIn(db.sql, 'glossary', 'A', 'In a team', 'Linked', 'Private');

      expect(await open(db)).toEqual([
        ['glossary', 'In a team', 'Design', false],
        ['glossary', 'Linked', null, true],
      ]);
    });

    it('passes over a link to another tab, one that expired, and a document in the Trash', async () => {
      const db = sqliteD1();
      for (const id of ['A', 'Other tab', 'This tab', 'Expired', 'Binned']) liveDoc(db.sql, id);
      link(db, 'Other tab', { tab_id: 'solo' });
      link(db, 'This tab', { tab_id: 'glossary' });
      link(db, 'Expired', { expires_at: T0 });
      link(db, 'Binned', {});
      db.sql.exec("UPDATE documents SET trashed_at = 1 WHERE id = 'Binned'");
      tabIn(db.sql, 'glossary', 'A', 'Other tab', 'This tab', 'Expired', 'Binned');

      expect(await open(db)).toEqual([['glossary', 'This tab', null, true]]);
    });
  });

  it('answers a joined teammate, who may delete a team document', async () => {
    const db = sqliteD1();
    row(db.sql, 'teams', { id: 'team', name: 'Team', created_at: T0, updated_at: T0 });
    row(db.sql, 'team_members', {
      id: 'm-bob',
      team_id: 'team',
      user_id: 'user_bob',
      role: 'member',
      status: 'joined',
      created_at: T0,
      updated_at: T0,
    });
    liveDoc(db.sql, 'A', 'user_alice', 'team');

    const res = await get(db, { owner: 'user_bob', sessionAccountId: 'user_bob' });

    expect(res?.status).toBe(200);
    // The counts alone: where they are would name the owner's private documents.
    expect(await res?.json()).toEqual({ sharedTabs: { tabs: 0, documents: 0 } });
  });

  it('refuses anyone who may not delete it', async () => {
    const db = sqliteD1();
    liveDoc(db.sql, 'A');

    expect((await get(db, { owner: 'stranger' }))?.status).toBe(403);
    expect((await get(db))?.status).toBe(400);
  });

  it('is a 404 for a missing document', async () => {
    const db = sqliteD1();

    expect((await get(db, { owner: 'owner' }))?.status).toBe(404);
  });
});
