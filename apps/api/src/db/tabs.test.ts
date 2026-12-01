import { describe, expect, it, vi } from 'vitest';
import type { Tab } from '@livedoc/document';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { copyDocument } from './documents';
import {
  getTab,
  isTabRevStale,
  normalizeReorderEntry,
  renameTab,
  seedTabs,
  swapTabData,
  upsertTab,
  upsertTabAtRev,
} from './tabs';
import { tabStatsOfData } from './tab-stats';

// normalizeReorderEntry is the pure decision the reorder batch leans
// on (docs/specs/006-document/tab-folders.md): it decides what folder value lands on each
// document_tabs row. The D1 batch itself needs a live binding to test,
// but this normalisation — legacy-string vs object, and the
// empty-name-to-NULL guard — is where the folder correctness lives.

describe('normalizeReorderEntry', () => {
  it('treats a legacy plain-string entry as loose (folder null)', () => {
    expect(normalizeReorderEntry('tab-1')).toEqual({ id: 'tab-1', folder: null });
  });

  it('keeps a real folder name', () => {
    expect(normalizeReorderEntry({ id: 'tab-1', folder: 'Org' })).toEqual({
      id: 'tab-1',
      folder: 'Org',
    });
  });

  it('trims surrounding whitespace from the folder name', () => {
    expect(normalizeReorderEntry({ id: 'tab-1', folder: '  Org ' }).folder).toBe('Org');
  });

  it('collapses empty / whitespace / null / undefined folder to null (no blank folders persist)', () => {
    expect(normalizeReorderEntry({ id: 'tab-1', folder: '' }).folder).toBeNull();
    expect(normalizeReorderEntry({ id: 'tab-1', folder: '   ' }).folder).toBeNull();
    expect(normalizeReorderEntry({ id: 'tab-1', folder: null }).folder).toBeNull();
    expect(normalizeReorderEntry({ id: 'tab-1' }).folder).toBeNull();
  });
});

// Every write of a tab advances its revision (docs/specs/024-agents/agent-changesets.md "The tab
// revision"), and the trigger refuses a data write that does not (CS3). Real SQLite, every migration.
describe('tab revisions', () => {
  const tab = (id: string, label = 'x'): Tab => ({
    id,
    name: 'Board',
    elements: [
      { id: 'a', type: 'shape', shape: 'square', x: 0, y: 0, width: 10, height: 10, label },
    ],
  });

  function documentWith(): SqliteD1 {
    const db = sqliteD1();
    db.sql.exec(`INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at)
                 VALUES ('D', 'o', 'Doc', 0, 1, 1)`);
    return db;
  }
  const revOf = (db: SqliteD1, id: string) =>
    db.sql.prepare('SELECT rev FROM tabs WHERE id = ?').get(id)!.rev as number;

  it('seeds at 1, and a retried seed advances', async () => {
    const db = documentWith();
    await seedTabs(db.env, 'D', [tab('t1')]);
    expect(revOf(db, 't1')).toBe(1);
    await seedTabs(db.env, 'D', [tab('t1', 'y')]);
    expect(revOf(db, 't1')).toBe(2);
  });

  it('upserts at 1 and advances on every save, answering the new revision', async () => {
    const db = documentWith();
    expect(await upsertTab(db.env, 'D', tab('t1'), 0)).toBe(1);
    expect(await upsertTab(db.env, 'D', tab('t1', 'y'), 0)).toBe(2);
    expect(revOf(db, 't1')).toBe(2);
  });

  it('writes at an expected revision and refuses a stale one, writing nothing', async () => {
    const db = documentWith();
    expect(await upsertTabAtRev(db.env, 'D', tab('t1'), 0, 0)).toBe(1);
    expect(await upsertTabAtRev(db.env, 'D', tab('t1', 'y'), 0, 1)).toBe(2);
    await expect(upsertTabAtRev(db.env, 'D', tab('t1', 'z'), 0, 1)).rejects.toThrow(
      'tab_rev_stale',
    );
    expect(revOf(db, 't1')).toBe(2);
    expect(
      JSON.parse(db.sql.prepare("SELECT data FROM tabs WHERE id = 't1'").get()!.data as string),
    ).toMatchObject({ elements: [{ label: 'y' }] });
    expect(isTabRevStale(new Error('D1_ERROR: tab_rev_stale: SQLITE_CONSTRAINT'))).toBe(true);
  });

  it('advances on a rename, a board swap and a copy starts at 1', async () => {
    const db = documentWith();
    await upsertTab(db.env, 'D', tab('t1'), 0);
    await renameTab(db.env, 't1', 'Renamed');
    expect(revOf(db, 't1')).toBe(2);
    const data = db.sql.prepare("SELECT data FROM tabs WHERE id = 't1'").get()!.data as string;
    expect(
      await swapTabData(
        db.env,
        'D',
        't1',
        data,
        '{"elements":[]}',
        tabStatsOfData('{"elements":[]}').stats,
      ),
    ).toBe(true);
    expect(revOf(db, 't1')).toBe(3);
    await copyDocument(db.env, 'D', 'D2', 'o', 'Copy');
    const copied = db.sql
      .prepare(
        "SELECT t.rev FROM tabs t JOIN document_tabs dt ON dt.tab_id = t.id WHERE dt.document_id = 'D2'",
      )
      .get()!;
    expect(copied.rev).toBe(1);
  });

  // docs/specs/006-document/kinds-outside-the-canvas.md "The surface": the row keeps its tab's kind, written with the
  // body by every writer, so a document's outline names it without reading a body.
  it('keeps the tab’s kind in its row, through a seed, a save and a copy', async () => {
    const db = documentWith();
    const kindOf = (id: string) =>
      db.sql.prepare('SELECT kind FROM tabs WHERE id = ?').get(id)!.kind as string | null;
    const textDocument: Tab = {
      id: 'w',
      name: 'Notes',
      kind: 'text-document',
      format: 'odf',
      elements: [],
    };
    await seedTabs(db.env, 'D', [textDocument, tab('t1')]);
    expect(kindOf('w')).toBe('text-document');
    expect(kindOf('t1')).toBeNull();
    await upsertTab(db.env, 'D', { ...tab('t2'), kind: 'board' }, 1);
    expect(kindOf('t2')).toBe('board');
    await copyDocument(db.env, 'D', 'D2', 'o', 'Copy');
    const copied = db.sql
      .prepare(
        "SELECT t.kind FROM tabs t JOIN document_tabs dt ON dt.tab_id = t.id WHERE dt.document_id = 'D2' ORDER BY dt.order_index",
      )
      .all()
      .map((r) => r.kind);
    expect(copied).toEqual(['text-document', null, 'board']);
  });

  // docs/specs/034-text-documents/objects.md "A drawing tab", "Copying": the row keeps its text document tab, written
  // with the body by every writer; a copy names the copy's text document tab.
  it('keeps a drawing tab’s text document tab in its row, through a seed, a save and a copy', async () => {
    const db = documentWith();
    const drawingOfRow = (id: string) =>
      db.sql.prepare('SELECT drawing_of FROM tabs WHERE id = ?').get(id)!.drawing_of as
        string | null;
    const textDocument: Tab = { id: 'w', name: 'Notes', kind: 'text-document', elements: [] };
    await seedTabs(db.env, 'D', [textDocument, { ...tab('d1'), drawingOf: 'w' }]);
    expect(drawingOfRow('d1')).toBe('w');
    expect(drawingOfRow('w')).toBeNull();
    await upsertTab(db.env, 'D', { ...tab('d2'), drawingOf: 'w' }, 2);
    expect(drawingOfRow('d2')).toBe('w');
    await copyDocument(db.env, 'D', 'D2', 'o', 'Copy');
    const copied = db.sql
      .prepare(
        "SELECT t.id, t.drawing_of, t.data FROM tabs t JOIN document_tabs dt ON dt.tab_id = t.id WHERE dt.document_id = 'D2' ORDER BY dt.order_index",
      )
      .all() as { id: string; drawing_of: string | null; data: string }[];
    const copiedText = copied[0]!.id;
    expect(copiedText).not.toBe('w');
    expect(copied.map((r) => r.drawing_of)).toEqual([null, copiedText, copiedText]);
    expect(copied.map((r) => (JSON.parse(r.data) as Tab).drawingOf)).toEqual([
      undefined,
      copiedText,
      copiedText,
    ]);
  });

  it('reads the revision with the tab', async () => {
    const db = documentWith();
    await upsertTab(db.env, 'D', tab('t1'), 0);
    await upsertTab(db.env, 'D', tab('t1', 'y'), 0);
    expect((await getTab(db.env, 'D', 't1'))?.rev).toBe(2);
  });

  it('aborts a data write that does not advance the revision', async () => {
    const db = documentWith();
    await upsertTab(db.env, 'D', tab('t1'), 0);
    expect(() => db.sql.exec("UPDATE tabs SET data = '{}' WHERE id = 't1'")).toThrow(
      'tab_rev_stale',
    );
  });
});

// docs/specs/034-text-documents/migration.md "Pages mode removed": a tab still holding pages or articles names its
// document once, with the path, so a host that skipped the migration hears of it before upgrading past it.
describe('a tab read with unmigrated pages', () => {
  function documentWith(id: string, data: Record<string, unknown>): SqliteD1 {
    const db = sqliteD1();
    db.sql.exec(`INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at)
                 VALUES ('${id}', 'o', 'Doc', 0, 1, 1)`);
    db.sql.exec(
      `INSERT INTO tabs (id, name, data, updated_at) VALUES ('t1', 'Board', '${JSON.stringify(data)}', 1)`,
    );
    db.sql.exec(
      `INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES ('${id}', 't1', 0, 1)`,
    );
    return db;
  }

  it('warns once per document, naming the way to migrate', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = documentWith('P1', { elements: [], pages: [{ id: 'p', kind: 'article' }] });
    await getTab(db.env, 'P1', 't1');
    await getTab(db.env, 'P1', 't1');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatch(
      /^\[migrate-pages\] unmigrated P1 .*PAGES_MIGRATION=run/,
    );
    warn.mockRestore();
  });

  it('warns of stored articles too, and of nothing for a tab without them', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await getTab(
      documentWith('P2', { elements: [], articles: { a: { blocks: [] } } }).env,
      'P2',
      't1',
    );
    await getTab(documentWith('P3', { elements: [], pages: [], articles: {} }).env, 'P3', 't1');
    expect(warn.mock.calls.map((c) => String(c[0]).split(' ').slice(0, 3).join(' '))).toEqual([
      '[migrate-pages] unmigrated P2',
    ]);
    warn.mockRestore();
  });
});
