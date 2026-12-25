import { describe, expect, it, vi } from 'vitest';
import {
  Body,
  base64OfBytes,
  TextDocumentState,
  TEXT_DOCUMENT_LOG_UPDATES,
} from '@livedoc/text-documents';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { makeTestRouteContext } from '../routes/test-route-context';
import { handleDocuments } from '../routes/documents';
import { getTab } from '../db/tabs';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { RoomLiveTabs } from './room-live-tabs';
import { compactLiveTab, readLiveTabStateAt, replaceStateStatements } from './live-tab-store';
import { liveTabRevision, withLiveRevision } from './live-tab-revision';

// docs/specs/006-document/kinds-outside-the-canvas.md "The revision": the row's revision plus every update the room
// has stored, kept whole through compaction, never going back.

const ws = {} as WebSocket;
const sender = {
  ws,
  presenceId: 'p1',
  documentId: 'D',
  level: 'edit' as const,
  adderKey: null,
};

async function roomWith(db: SqliteD1) {
  await handleDocuments(
    makeTestRouteContext('POST', '/api/documents', {
      env: db.env,
      owner: 'owner',
      body: {
        id: 'D',
        name: 'D',
        tabs: [
          { id: 't1', name: 'T', kind: 'text-document', elements: [] },
          { id: 'c', name: 'C', elements: [] },
        ],
      },
    }),
  );
  return new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
    env: db.env,
    enqueue: (step) => step(),
    sequence: vi.fn(() => 7),
    sendTo: vi.fn(),
    position: () => ({ epoch: 'e', seq: 0 }),
  });
}

// Each update a new body, so every one is a change.
function typed(count: number): Uint8Array[] {
  const doc = TextDocumentState.load();
  const updates: Uint8Array[] = [];
  doc.on('update', (u: Uint8Array) => updates.push(u));
  for (let i = 0; i < count; i++) TextDocumentState.replaceBody(doc, Body.of(`x${i}`));
  return updates;
}

const send = (room: RoomLiveTabs, update: Uint8Array) =>
  room.accept(sender, { kind: 'text-document', tabId: 't1', update: base64OfBytes(update) });

describe('liveTabRevision', () => {
  it('moves with every stored update, from the row’s revision', async () => {
    const db = sqliteD1();
    const room = await roomWith(db);
    const row = (await getTab(db.env, 'D', 't1'))!.rev;
    const before = await liveTabRevision(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1');
    expect(before).toBe(row);
    for (const update of typed(3)) await send(room, update);
    expect(await liveTabRevision(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1')).toBe(row + 3);
  });

  it('keeps the count whole through compaction, and never goes back', async () => {
    const db = sqliteD1();
    const room = await roomWith(db);
    const row = (await getTab(db.env, 'D', 't1'))!.rev;
    const updates = typed(TEXT_DOCUMENT_LOG_UPDATES + 3);
    const seen: number[] = [];
    for (const update of updates) {
      await send(room, update);
      seen.push(await liveTabRevision(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1'));
    }
    const logged = db.sql.prepare('SELECT COUNT(*) AS n FROM text_document_updates').get() as {
      n: number;
    };
    // Compaction ran: fewer updates in the log than were stored.
    expect(logged.n).toBeLessThan(updates.length);
    expect(seen.at(-1)).toBe(row + updates.length);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBe(seen[i - 1]! + 1);
  });

  it('counts an update folded straight into the chunks', async () => {
    const db = sqliteD1();
    const room = await roomWith(db);
    const row = (await getTab(db.env, 'D', 't1'))!.rev;
    const [first] = typed(1);
    await compactLiveTab(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1', first);
    expect(await liveTabRevision(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1')).toBe(row + 1);
    await room.acceptPosted('D', 't1', typed(2)[1]!);
    expect(await liveTabRevision(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1')).toBe(row + 2);
  });

  it('keeps the count through a replacement, with a state or none', async () => {
    const db = sqliteD1();
    const room = await roomWith(db);
    const row = (await getTab(db.env, 'D', 't1'))!.rev;
    for (const update of typed(3)) await send(room, update);
    await db.env.DOCUMENT_DB.batch(
      replaceStateStatements(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1', null, 1),
    );
    expect(await liveTabRevision(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1')).toBe(row + 3);
    await send(room, typed(1)[0]!);
    await db.env.DOCUMENT_DB.batch(
      replaceStateStatements(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1', typed(1)[0]!, 1),
    );
    expect(await liveTabRevision(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1')).toBe(row + 4);
  });

  it('is the row’s revision for a tab that is not of the kind', async () => {
    const db = sqliteD1();
    await roomWith(db);
    const canvas = (await getTab(db.env, 'D', 'c'))!;
    expect(await withLiveRevision(db.env, canvas)).toEqual(canvas);
  });
});

describe('readLiveTabStateAt', () => {
  it('answers the state and the revision it was read at', async () => {
    const db = sqliteD1();
    const room = await roomWith(db);
    for (const update of typed(2)) await send(room, update);
    const read = await readLiveTabStateAt(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1');
    expect(read.rev).toBe(await liveTabRevision(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1'));
    const text = TextDocumentState.paragraphs(TextDocumentState.load([read.state])).map(
      (p) => p.text,
    );
    expect(text).toEqual(['x1']);
  });
});
