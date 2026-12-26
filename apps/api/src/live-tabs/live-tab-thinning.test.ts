// docs/specs/034-text-documents/live-editing-and-storage.md "Thinning".
import { describe, expect, it } from 'vitest';
import { TextDocumentState } from '@livedoc/text-documents';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { makeTestRouteContext } from '../routes/test-route-context';
import { handleDocuments } from '../routes/documents';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import type { LiveTabKind } from './live-tab-kind';
import { appendLiveTabUpdate, compactLiveTab, readLiveTabState } from './live-tab-store';

// The text document's kind, thinned from its first byte.
const KIND: LiveTabKind = {
  ...TEXT_DOCUMENT_LIVE_TAB,
  thinning: { ...TEXT_DOCUMENT_LIVE_TAB.thinning!, fromBytes: 0 },
};

async function documentWithTab(): Promise<SqliteD1> {
  const db = sqliteD1();
  await handleDocuments(
    makeTestRouteContext('POST', '/api/documents', {
      env: db.env,
      owner: 'owner',
      body: {
        id: 'D',
        name: 'D',
        tabs: [{ id: 't1', name: 'T', kind: 'text-document', elements: [] }],
      },
    }),
  );
  return db;
}

/** A writer whose every change is appended to the tab's log. */
function writer(db: SqliteD1, kind: LiveTabKind) {
  const doc = TextDocumentState.load();
  const changes: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => changes.push(update));
  return async (text: string) => {
    TextDocumentState.replaceBody(doc, [{ text }]);
    for (const update of changes.splice(0)) await appendLiveTabUpdate(db.env, kind, 't1', update);
  };
}

const stored = async (db: SqliteD1) =>
  new TextDecoder().decode(await readLiveTabState(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1'));

const read = async (db: SqliteD1) =>
  TextDocumentState.paragraphs(
    TextDocumentState.load([await readLiveTabState(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1')]),
  ).map((p) => p.text);

describe('a compaction that thins', () => {
  it('keeps a change one cycle, then lets its deleted text go', async () => {
    const db = await documentWithTab();
    const write = writer(db, KIND);
    await write('an early draft');
    await write('as it stands');

    await compactLiveTab(db.env, KIND, 't1');
    expect(await stored(db)).toContain('early draft');

    await compactLiveTab(db.env, KIND, 't1');
    expect(await stored(db)).not.toContain('early draft');
    expect(await read(db)).toEqual(['as it stands']);
  });

  it('takes what is written next', async () => {
    const db = await documentWithTab();
    const write = writer(db, KIND);
    await write('one');
    await write('two');
    await compactLiveTab(db.env, KIND, 't1');
    await compactLiveTab(db.env, KIND, 't1');

    await write('three');

    expect(await read(db)).toEqual(['three']);
  });

  it('leaves a state below its size whole', async () => {
    const db = await documentWithTab();
    const write = writer(db, TEXT_DOCUMENT_LIVE_TAB);
    await write('an early draft');
    await write('as it stands');

    await compactLiveTab(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1');
    await compactLiveTab(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1');

    expect(await stored(db)).toContain('early draft');
  });

  it('keeps the state whole where the versions cannot be read', async () => {
    const db = await documentWithTab();
    const write = writer(db, KIND);
    await write('an early draft');
    await write('as it stands');
    await compactLiveTab(db.env, KIND, 't1');
    const broken: LiveTabKind = {
      ...KIND,
      thinning: { ...KIND.thinning!, versions: 'no_such_table' },
    };

    await compactLiveTab(db.env, broken, 't1');

    expect(await stored(db)).toContain('early draft');
  });
});
