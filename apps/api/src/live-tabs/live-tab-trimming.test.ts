// docs/specs/034-text-documents/live-editing-and-storage.md "Trimming".
import * as Y from 'yjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VersionSnapshots } from '@livedoc/live-updates';
import { TextDocumentState } from '@livedoc/text-documents';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { makeTestRouteContext } from '../routes/test-route-context';
import { handleDocuments } from '../routes/documents';
import {
  putVersionStatement,
  rowBytes,
  snapshotAt,
  versionRows,
  type VersionKind,
  type VersionRow,
} from '../live-versions/version-rows';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { TEXT_DOCUMENT_VERSIONED } from '../text-documents/text-document-versions';
import type { LiveTabKind } from './live-tab-kind';
import { appendLiveTabUpdate, compactLiveTab, readLiveTabState } from './live-tab-store';

const TABLES = TEXT_DOCUMENT_VERSIONED.tables;
// A paragraph of this many of one letter stands for each draft.
const DRAFT = 2_000;
const draft = (letter: string) => letter.repeat(DRAFT);

type Limits = { fromBytes: number; toBytes: number; keepsBytes: number };

/** The text document's kind, thinned from its first byte and trimmed at these sizes. */
const kindTrimming = (limits: Limits): LiveTabKind => ({
  ...TEXT_DOCUMENT_LIVE_TAB,
  thinning: {
    ...TEXT_DOCUMENT_LIVE_TAB.thinning!,
    fromBytes: 0,
    trim: { ...TEXT_DOCUMENT_LIVE_TAB.thinning!.trim!, ...limits },
  },
});

async function takeVersion(db: SqliteD1, letter: string, kind: VersionKind): Promise<void> {
  const rows = await versionRows(db.env, TABLES, 't1');
  const { stateVector, deletions } = VersionSnapshots.stateOf(
    await readLiveTabState(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1'),
  );
  const row: VersionRow = {
    tabId: 't1',
    seq: rows.length + 1,
    id: letter,
    kind,
    name: kind === 'named' ? letter : null,
    takenAt: Date.now(),
    takenBy: null,
    restoredFrom: null,
    stateVector,
    deletions: VersionSnapshots.addedBytes(
      deletions,
      rows.map((r) => r.deletions),
    ),
    editors: [],
    deletedBy: {},
    bytes: 0,
    term: 0,
    blob: null,
    reason: null,
    pinned: false,
  };
  await db.env.DOCUMENT_DB.batch([
    putVersionStatement(db.env, TABLES, { ...row, bytes: rowBytes(row) }),
  ]);
}

/** A tab rewritten draft by draft, a version of each, compacted once so every draft has stood a cycle. */
async function rewritten(versions: readonly (readonly [string, VersionKind])[]): Promise<SqliteD1> {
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
  const doc = TextDocumentState.load();
  const changes: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => changes.push(update));
  for (const [letter, kind] of versions) {
    TextDocumentState.replaceBody(doc, [{ text: draft(letter) }]);
    for (const update of changes.splice(0))
      await appendLiveTabUpdate(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1', update);
    await takeVersion(db, letter, kind);
  }
  // Below every trim size, so this one only settles the drafts.
  await compactLiveTab(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1');
  return db;
}

const FIVE = [
  ['a', 'automatic'],
  ['b', 'automatic'],
  ['c', 'named'],
  ['d', 'automatic'],
  ['e', 'automatic'],
] as const;

const state = (db: SqliteD1) => readLiveTabState(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1');
const holds = async (db: SqliteD1) => {
  const text = new TextDecoder().decode(await state(db));
  return ['a', 'b', 'c', 'd', 'e'].filter((letter) => text.includes(draft(letter)));
};
const kept = async (db: SqliteD1) =>
  (await versionRows(db.env, TABLES, 't1')).map((r) => r.id).join('');

/** A kept version as a reader draws it from the stored state. */
async function reads(db: SqliteD1, id: string): Promise<string[]> {
  const rows = await versionRows(db.env, TABLES, 't1');
  const whole = new Y.Doc({ gc: false });
  Y.applyUpdate(whole, await state(db));
  const then = Y.createDocFromSnapshot(
    whole,
    Y.decodeSnapshot(
      snapshotAt(
        rows,
        rows.findIndex((r) => r.id === id),
      ),
    ),
  );
  return TextDocumentState.paragraphs(then).map((p) => p.text);
}

afterEach(() => vi.restoreAllMocks());

describe('a compaction that trims', () => {
  it('lets the oldest automatic version go, and its text, when that is enough', async () => {
    const db = await rewritten(FIVE);
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const before = (await state(db)).byteLength;
    const limits = { fromBytes: before - 500, toBytes: before - 1_000, keepsBytes: 0 };

    await compactLiveTab(db.env, kindTrimming(limits), 't1');

    expect(await kept(db)).toBe('bcde');
    expect(await holds(db)).toEqual(['b', 'c', 'd', 'e']);
    expect((await state(db)).byteLength).toBeLessThanOrEqual(limits.toBytes);
    expect(await reads(db, 'b')).toEqual([draft('b')]);
    expect(info.mock.calls.flat().join('\n')).toContain(
      '[text-document] trimmed tab=t1 versions=1',
    );
  });

  it('keeps named versions and the newest, and says when that leaves it too large', async () => {
    const db = await rewritten(FIVE);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await compactLiveTab(db.env, kindTrimming({ fromBytes: 0, toBytes: 0, keepsBytes: 0 }), 't1');

    expect(await kept(db)).toBe('ce');
    expect(await holds(db)).toEqual(['c', 'e']);
    expect(await reads(db, 'c')).toEqual([draft('c')]);
    expect(warn.mock.calls.flat().join('\n')).toContain('[text-document] trim-short tab=t1');
  });

  it('trims a document heavy by itself no lower than its weight and the versions’ share', async () => {
    const db = await rewritten(FIVE);
    // Three drafts are held by automatic versions alone: one and a half of them may stay.
    const limits = { fromBytes: 0, toBytes: 0, keepsBytes: DRAFT * 1.5 };

    await compactLiveTab(db.env, kindTrimming(limits), 't1');

    expect(await kept(db)).toBe('cde');
    expect(await holds(db)).toEqual(['c', 'd', 'e']);
  });

  it('leaves every version of a state under the size', async () => {
    const db = await rewritten(FIVE);
    const size = (await state(db)).byteLength;

    await compactLiveTab(
      db.env,
      kindTrimming({ fromBytes: size, toBytes: 0, keepsBytes: 0 }),
      't1',
    );

    expect(await kept(db)).toBe('abcde');
    expect(await holds(db)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('trims a text document past 10 MB down to 8 MB, its versions keeping 2 MB', () => {
    expect(TEXT_DOCUMENT_LIVE_TAB.thinning!.trim).toMatchObject({
      fromBytes: 10_000_000,
      toBytes: 8_000_000,
      keepsBytes: 2_000_000,
    });
  });
});
