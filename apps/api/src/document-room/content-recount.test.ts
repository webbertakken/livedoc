// docs/specs/013-workspace/empty-document-cleanup.md "The sweep": the room counts its content anew, and looks beside its
// tabs and in its history, before its document is moved.
import type { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { TextDocumentState } from '@livedoc/text-documents';
import { appendLiveTabUpdate } from '../live-tabs/live-tab-store';
import { insert } from '../db/test-trash-fixtures';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { keptContentControl } from '../text-documents/test-kept-document';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { recountContent } from './content-recount';

const D = 'doc-1';

function documentOf(kind: string): SqliteD1 {
  const db = sqliteD1();
  insert(db.sql, 'document', { id: D, saved_at: 1, created_at: 1 });
  insert(db.sql, 'tabs', {
    id: 't1',
    name: 'T',
    data: JSON.stringify({ kind, elements: [] }),
    updated_at: 0,
  });
  insert(db.sql, 'document_tabs', { document_id: D, tab_id: 't1', order_index: 0, added_at: 0 });
  return db;
}

function spreadsheet(layout: object = {}, cells = 0): SqliteD1 {
  const db = documentOf('sheet');
  insert(db.sql, 'workbook', {
    document_id: D,
    format: 'ods',
    settings: '{}',
    created_at: 1,
    updated_at: 1,
  });
  sheet(db.sql, 's1', 't1', layout, cells);
  return db;
}

function sheet(sql: DatabaseSync, id: string, tabId: string, layout: object, cells: number) {
  insert(sql, 'sheets', {
    document_id: D,
    id,
    tab_id: tabId,
    title: id,
    layout: JSON.stringify(layout),
    rev: 1,
    cell_count: cells,
    created_at: 1,
    updated_at: 1,
    updated_by: '{}',
  });
}

const holds = async (db: SqliteD1) => (await recountContent(db.env, D)).hasContent;

const store = (db: SqliteD1, update: Uint8Array) =>
  appendLiveTabUpdate(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1', update);

const digest = (db: SqliteD1, characters: number, hasContent: 0 | 1) =>
  insert(db.sql, 'text_document_digest', {
    tab_id: 't1',
    characters,
    words: 0,
    pages: 1,
    has_content: hasContent,
    state_bytes: 1,
    written_at: 1,
  });

describe('recountContent', () => {
  it('finds nothing in a document of any kind that nobody made anything in', async () => {
    expect(await holds(documentOf('diagram'))).toBe(false);
    expect(await holds(documentOf('text-document'))).toBe(false);
    expect(await holds(spreadsheet({ rows: ['a'], cols: ['b'], colWidth: 100 }))).toBe(false);
  });

  it('counts a text document from its state, not from the digest an earlier version wrote', async () => {
    const db = documentOf('text-document');
    await store(db, keptContentControl());
    digest(db, 0, 0);
    expect(await recountContent(db.env, D)).toMatchObject({ hasContent: true, firstTabCount: 1 });
  });

  it('finds what was written in a text document and taken out since', async () => {
    const db = documentOf('text-document');
    const doc = TextDocumentState.load();
    TextDocumentState.replaceBody(doc, [{ text: 'The whole report.' }]);
    TextDocumentState.replaceBody(doc, []);
    await store(db, TextDocumentState.encode(doc));
    expect(await recountContent(db.env, D)).toMatchObject({ hasContent: true, firstTabCount: 0 });
  });

  it('finds the stored file of a PDF document that nobody marked', async () => {
    expect(await holds(documentOf('pdf'))).toBe(true);
  });

  it('finds a named version of a text document that never held a word, and no automatic one', async () => {
    const db = documentOf('text-document');
    const version = (seq: number, kind: string) =>
      insert(db.sql, 'text_document_versions', {
        tab_id: 't1',
        seq,
        id: `v${seq}`,
        kind,
        taken_at: 1,
        state_vector: '',
        deletions: '',
        editors: '[]',
        deleted_by: '{}',
        bytes: 0,
      });
    version(1, 'automatic');
    expect(await holds(db)).toBe(false);
    version(2, 'named');
    expect(await holds(db)).toBe(true);
  });

  it('finds a chart over a spreadsheet’s empty cells', async () => {
    expect(await holds(spreadsheet({ objects: [{ id: 'o1' }] }))).toBe(true);
  });

  it('finds a spreadsheet’s cells taken out since, a deleted sheet still stored and a named version', async () => {
    const cleared = spreadsheet();
    insert(cleared.sql, 'sheet_history_cells', {
      document_id: D,
      seq: 1,
      sheet_id: 's1',
      row_id: 'r',
      col_id: 'c',
      existed: 1,
      input: '12',
    });
    expect(await holds(cleared)).toBe(true);

    const deleted = spreadsheet();
    sheet(deleted.sql, 's2', 'gone', {}, 3);
    expect(await holds(deleted)).toBe(true);

    const named = spreadsheet();
    insert(named.sql, 'sheet_versions', {
      document_id: D,
      seq: 1,
      id: 'v1',
      kind: 'named',
      taken_at: 1,
      editors: '[]',
      shape: '{}',
    });
    expect(await holds(named)).toBe(true);
  });

  it('finds a card whose board is gone, and a slide whose picture is, but no empty deck', async () => {
    const cards = documentOf('diagram');
    insert(cards.sql, 'items', {
      document_id: D,
      id: 'i1',
      type: 'task',
      item_key: 1,
      rank: 'a',
      fields: '{}',
      rev: 1,
      created_at: 1,
      updated_at: 1,
      created_by: '{}',
      updated_by: '{}',
    });
    expect(await holds(cards)).toBe(true);

    const deck = documentOf('diagram');
    const present = (slides: object[]) =>
      deck.sql
        .prepare('UPDATE document SET presentation = ?')
        .run(JSON.stringify({ decks: [{ slides }] }));
    present([]);
    expect(await holds(deck)).toBe(false);
    present([{ id: 's', tabId: 't1', elementIds: [], notes: 'Say thanks' }]);
    expect(await holds(deck)).toBe(true);
  });

  it('asks only of the tables a room’s storage holds', async () => {
    const tables = new Set(['document', 'tabs', 'document_tabs', 'items', 'sheets']);
    expect(await recountContent(documentOf('diagram').env, D, tables)).toMatchObject({
      hasContent: false,
    });
  });
});
