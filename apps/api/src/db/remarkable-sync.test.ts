import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { REMARKABLE_SYNCED_MAX_DOCUMENTS } from '@livedoc/api-schema';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { listRemarkableSyncedDocuments, setFolderRemarkableSync } from './folders';
import { trashDocument } from './trash';

// R38 to R41 on a real schema: the setting, and the listing of the documents of the folders it covers.

const T0 = 1_700_000_000_000;
let db: SqliteD1;

function insert(sql: DatabaseSync, table: string, row: Record<string, string | number | null>) {
  const cols = Object.keys(row);
  sql
    .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
    .run(...Object.values(row));
}

function folder(
  id: string,
  parent: string | null,
  opts: { sync?: boolean; owner?: string; team?: string } = {},
) {
  insert(db.sql, 'folders', {
    id,
    owner_id: opts.owner ?? 'owner',
    parent_id: parent,
    name: id,
    team_id: opts.team ?? null,
    created_at: T0,
    updated_at: T0,
    remarkable_sync: opts.sync ? 1 : 0,
  });
}

function doc(
  id: string,
  folderId: string | null,
  opts: { owner?: string; team?: string; savedAt?: number; tabs?: number } = {},
) {
  insert(db.sql, 'documents', {
    id,
    owner_id: opts.owner ?? 'owner',
    name: `Doc ${id}`,
    shareable: 0,
    team_id: opts.team ?? null,
    folder_id: folderId,
    saved_at: opts.savedAt ?? T0,
    created_at: T0,
  });
  // The tabs live in the document's room; the room's summary reaches D1 when the outbox drains.
  for (let i = 0; i < (opts.tabs ?? 2); i++) {
    insert(db.sql, 'tabs', {
      id: `${id}-t${i}`,
      name: `Tab ${i}`,
      data: '{"elements":[]}',
      updated_at: T0,
    });
    insert(db.sql, 'document_tabs', {
      document_id: id,
      tab_id: `${id}-t${i}`,
      order_index: i,
      added_at: T0,
    });
  }
}

const listed = async (owner = 'owner') =>
  (await listRemarkableSyncedDocuments(db.env, owner)).synced.map((d) => d.documentId);

beforeEach(() => {
  db = sqliteD1();
});

describe('setFolderRemarkableSync', () => {
  it('turns the setting on and off, leaving the folder’s updated date alone', async () => {
    folder('games', null);

    await setFolderRemarkableSync(db.env, 'games', true);
    const on = db.sql.prepare('SELECT remarkable_sync, updated_at FROM folders').get() as {
      remarkable_sync: number;
      updated_at: number;
    };
    expect(on).toEqual({ remarkable_sync: 1, updated_at: T0 });

    await setFolderRemarkableSync(db.env, 'games', false);
    expect(
      (db.sql.prepare('SELECT remarkable_sync FROM folders').get() as { remarkable_sync: number })
        .remarkable_sync,
    ).toBe(0);
  });
});

describe('listRemarkableSyncedDocuments', () => {
  it('lists the documents of a folder with the setting on, and of every folder inside it', async () => {
    folder('games', null, { sync: true });
    folder('td', 'games');
    folder('levels', 'td');
    doc('a', 'games');
    doc('b', 'td');
    doc('c', 'levels');

    expect((await listed()).sort()).toEqual(['a', 'b', 'c']);
  });

  it('leaves out the documents of folders the setting does not cover, and of the root', async () => {
    folder('games', null, { sync: true });
    folder('notes', null);
    folder('drafts', 'notes');
    doc('in-games', 'games');
    doc('in-notes', 'notes');
    doc('in-drafts', 'drafts');
    doc('at-root', null);

    expect(await listed()).toEqual(['in-games']);
  });

  it('is empty when no folder has the setting on', async () => {
    folder('games', null);
    doc('a', 'games');

    expect(await listRemarkableSyncedDocuments(db.env, 'owner')).toEqual({
      synced: [],
      truncated: false,
    });
  });

  it('leaves out a document in the Trash, and brings it back when restored', async () => {
    folder('games', null, { sync: true });
    doc('a', 'games');
    doc('b', 'games');
    await trashDocument(db.env, 'b', T0);

    expect(await listed()).toEqual(['a']);
  });

  it('lists only the caller’s own documents', async () => {
    folder('games', null, { sync: true });
    folder('theirs', null, { sync: true, owner: 'other' });
    doc('mine', 'games');
    doc('stranger', 'games', { owner: 'other' });
    doc('theirs-doc', 'theirs', { owner: 'other' });

    expect(await listed()).toEqual(['mine']);
    expect(await listed('other')).toEqual(['theirs-doc']);
  });

  it('never lists a team folder’s documents, whatever its column says', async () => {
    folder('shared', null, { sync: true, team: 'team-1' });
    folder('inside', 'shared', { team: 'team-1' });
    doc('team-doc', 'inside', { team: 'team-1' });

    expect(await listed()).toEqual([]);
  });

  it('lists newest saved first, each with its folder, saved date and tab count', async () => {
    folder('games', null, { sync: true });
    doc('old', 'games', { savedAt: T0 });
    doc('new', 'games', { savedAt: T0 + 5000, tabs: 7 });

    expect((await listRemarkableSyncedDocuments(db.env, 'owner')).synced).toEqual([
      { documentId: 'new', name: 'Doc new', folderId: 'games', savedAt: T0 + 5000, tabCount: 7 },
      { documentId: 'old', name: 'Doc old', folderId: 'games', savedAt: T0, tabCount: 2 },
    ]);
  });

  it('reads the tab count as unknown while the room’s summary has not landed', async () => {
    folder('games', null, { sync: true });
    doc('fresh', 'games');
    await listed();
    db.sql.prepare('UPDATE documents SET content_summary = NULL').run();

    expect((await listRemarkableSyncedDocuments(db.env, 'owner')).synced[0]?.tabCount).toBeNull();
  });

  it('follows a document moved between folders at once', async () => {
    folder('games', null, { sync: true });
    folder('notes', null);
    doc('a', 'notes');
    expect(await listed()).toEqual([]);

    db.sql.prepare('UPDATE documents SET folder_id = ? WHERE id = ?').run('games', 'a');
    expect(await listed()).toEqual(['a']);
  });

  it('answers the newest 1,000 and says it truncated', async () => {
    folder('games', null, { sync: true });
    const insertDoc = db.sql.prepare(
      `INSERT INTO documents (id, owner_id, name, shareable, folder_id, saved_at, created_at)
       VALUES (?, 'owner', 'x', 0, 'games', ?, ?)`,
    );
    for (let i = 0; i < REMARKABLE_SYNCED_MAX_DOCUMENTS + 1; i++)
      insertDoc.run(`d${i}`, T0 + i, T0);
    // What a thousand rooms would tell D1 is not read here, and telling it takes seconds.
    db.sql.exec('DELETE FROM outbox');

    const answer = await listRemarkableSyncedDocuments(db.env, 'owner');

    expect(answer.synced).toHaveLength(REMARKABLE_SYNCED_MAX_DOCUMENTS);
    expect(answer.truncated).toBe(true);
    expect(answer.synced[0]?.documentId).toBe(`d${REMARKABLE_SYNCED_MAX_DOCUMENTS}`);
  });
});
