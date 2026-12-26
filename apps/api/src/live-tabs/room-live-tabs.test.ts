import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Body,
  INSERTION_MARK,
  LiveThreads,
  TextDocumentState,
  TEXT_DOCUMENT_CHUNK_BYTES,
  TEXT_DOCUMENT_FRAME_CHARS,
  TEXT_DOCUMENT_LOG_BYTES,
  TEXT_DOCUMENT_LOG_UPDATES,
  TEXT_DOCUMENT_MAX_CHARS,
} from '@livedoc/text-documents';
import { gateClientOp } from '../room-op-gate';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { makeTestRouteContext } from '../routes/test-route-context';
import { handleDocuments } from '../routes/documents';
import { base64OfBytes, bytesOfBase64 } from '@livedoc/text-documents';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { LOCK_SETTLES_MS, RoomLiveTabs, liveTabFrameOf } from './room-live-tabs';
import { storedUpdates as storedOf } from './live-tab-store';
import { documentPlacesImage } from '../db/image-refs';

const storedUpdates = (env: Parameters<typeof storedOf>[0], tabId: string) =>
  storedOf(env, TEXT_DOCUMENT_LIVE_TAB, tabId);

// docs/specs/034-text-documents/live-editing-and-storage.md "Storage" and "Share roles": the room is the one writer,
// stores an update before relaying it, and relays a text document's edits from an Editor only.

const ws = {} as WebSocket;

// Sized past the spec's character limit: the compaction and folding tests store more text than one document holds.
const ROOMY = { characters: Number.MAX_SAFE_INTEGER, stateBytes: Number.MAX_SAFE_INTEGER };

async function roomWith(db: SqliteD1, caps?: typeof ROOMY) {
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
  const sequence = vi.fn(() => 7);
  const sendTo = vi.fn();
  const room = new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
    env: db.env,
    enqueue: (step) => step(),
    sequence,
    sendTo,
    position: () => ({ epoch: 'e', seq: 0 }),
    ...(caps ? { caps } : {}),
  });
  return { room, sequence, sendTo };
}

const frame = (tabId: string, text: string) => ({
  kind: 'text-document',
  tabId,
  update: base64OfBytes(TextDocumentState.fromBody(Body.of(text))),
});

describe('RoomLiveTabs, for a text document', () => {
  it('stores an update, then relays it and tells the sender its seq', async () => {
    const db = sqliteD1();
    const { room, sequence, sendTo } = await roomWith(db);
    const op = frame('t1', 'Typed');
    expect(
      await room.accept(
        { ws, presenceId: 'p1', documentId: 'D', level: 'edit' as const, adderKey: null },
        op,
        4,
      ),
    ).toBe(true);
    expect(await storedUpdates(db.env, 't1')).toHaveLength(1);
    expect(sequence).toHaveBeenCalledWith('p1', op, ws, expect.anything());
    expect(sendTo).toHaveBeenCalledWith(ws, { kind: 'cursor', epoch: 'e', seq: 7, ref: 4 });
  });

  it('refuses a frame that is malformed, does not decode, or is not for a text document', async () => {
    const db = sqliteD1();
    const { room, sequence } = await roomWith(db);
    const sender = {
      ws,
      presenceId: 'p1',
      documentId: 'D',
      level: 'edit' as const,
      adderKey: null,
    };
    expect(await room.accept(sender, { kind: 'text-document', tabId: 't1' })).toBe(false);
    expect(
      await room.accept(sender, {
        ...frame('t1', 'x'),
        update: base64OfBytes(Uint8Array.of(9, 9, 9)),
      }),
    ).toBe(false);
    expect(await room.accept(sender, { ...frame('t1', 'x'), update: '***' })).toBe(false);
    expect(await room.accept(sender, frame('c', 'x'))).toBe(false);
    expect(await room.accept({ ...sender, documentId: null }, frame('t1', 'x'))).toBe(false);
    expect(sequence).not.toHaveBeenCalled();
    expect(await storedUpdates(db.env, 't1')).toEqual([]);
  });

  it('compacts the log once it passes its size', async () => {
    const db = sqliteD1();
    const { room } = await roomWith(db, ROOMY);
    const sender = {
      ws,
      presenceId: 'p1',
      documentId: 'D',
      level: 'edit' as const,
      adderKey: null,
    };
    // Text that does not compress in an update: one big paragraph past the log's size.
    const big = Array.from({ length: TEXT_DOCUMENT_LOG_BYTES / 6 }, (_, i) =>
      (i * 7919).toString(36).padStart(6, '0'),
    ).join('');
    expect(await room.accept(sender, frame('t1', big))).toBe(true);
    const rows = db.sql.prepare('SELECT COUNT(*) AS n FROM text_document_updates').get() as {
      n: number;
    };
    expect(rows.n).toBe(0);
    const chunks = db.sql.prepare('SELECT COUNT(*) AS n FROM text_document_chunks').get() as {
      n: number;
    };
    expect(chunks.n).toBeGreaterThan(1);
    const state = TextDocumentState.load(await storedUpdates(db.env, 't1'));
    expect(TextDocumentState.paragraphs(state)).toEqual(Body.of(big));
  });

  // docs/specs/009-elements/images.md "A live tab's references": an image placed a moment ago is placed at once.
  it('adds the gallery images an update writes to the tab’s references as it stores it, by frame and by door', async () => {
    const db = sqliteD1();
    const { room } = await roomWith(db);
    const placing = (image: string) => {
      const doc = TextDocumentState.load([TextDocumentState.fromBody(Body.of('Text'))]);
      TextDocumentState.addMedia(doc, { [`k-${image}`]: { mediaType: 'image/png', image } });
      return TextDocumentState.encode(doc);
    };
    expect(await documentPlacesImage(db.env, 'D', 'img-1', null)).toBe(false);
    const editor = {
      ws,
      presenceId: 'p1',
      documentId: 'D',
      level: 'edit' as const,
      adderKey: null,
    };
    const op = { kind: 'text-document', tabId: 't1', update: base64OfBytes(placing('img-1')) };
    expect(await room.accept(editor, op, 1)).toBe(true);
    expect(await documentPlacesImage(db.env, 'D', 'img-1', null)).toBe(true);
    expect(await room.acceptPosted('D', 't1', placing('img-2'))).toBe('stored');
    expect(await documentPlacesImage(db.env, 'D', 'img-2', null)).toBe(true);
  });

  it('stores an update sent by the door and relays it as an op when it fits a frame', async () => {
    const db = sqliteD1();
    const { room, sequence } = await roomWith(db);
    const update = TextDocumentState.fromBody(Body.of('Pasted'));
    expect(await room.acceptPosted('D', 't1', update)).toBe('stored');
    expect(await storedUpdates(db.env, 't1')).toHaveLength(1);
    expect(sequence).toHaveBeenCalledWith(
      'system',
      {
        kind: 'text-document',
        tabId: 't1',
        update: base64OfBytes(update),
      },
      undefined,
      expect.anything(),
    );
  });

  it('folds a door update past a chunk into the chunks and tells everyone the tab is stale', async () => {
    const db = sqliteD1();
    const { room, sequence } = await roomWith(db, ROOMY);
    const big = Array.from({ length: TEXT_DOCUMENT_CHUNK_BYTES / 5 }, (_, i) =>
      (i * 7919).toString(36).padStart(6, '0'),
    ).join('');
    const update = TextDocumentState.fromBody(Body.of(big));
    expect(update.byteLength).toBeGreaterThan(TEXT_DOCUMENT_CHUNK_BYTES);
    expect(await room.acceptPosted('D', 't1', update)).toBe('stored');
    const logged = db.sql.prepare('SELECT COUNT(*) AS n FROM text_document_updates').get() as {
      n: number;
    };
    expect(logged.n).toBe(0);
    const state = TextDocumentState.load(await storedUpdates(db.env, 't1'));
    expect(TextDocumentState.paragraphs(state)).toEqual(Body.of(big));
    expect(sequence).toHaveBeenCalledWith(
      'system',
      {
        kind: 'text-document',
        tabId: 't1',
        stale: true,
      },
      undefined,
      expect.anything(),
    );
  });

  it('relays a door update too large for a frame as stale, stored in the log', async () => {
    const db = sqliteD1();
    const { room, sequence } = await roomWith(db);
    const text = Array.from({ length: TEXT_DOCUMENT_FRAME_CHARS / 5 }, (_, i) =>
      (i * 7919).toString(36).padStart(6, '0'),
    ).join('');
    expect(await room.acceptPosted('D', 't1', TextDocumentState.fromBody(Body.of(text)))).toBe(
      'stored',
    );
    expect(await storedUpdates(db.env, 't1')).toHaveLength(1);
    expect(sequence).toHaveBeenCalledWith(
      'system',
      {
        kind: 'text-document',
        tabId: 't1',
        stale: true,
      },
      undefined,
      expect.anything(),
    );
  });

  it('refuses a door update that does not decode or is for no text document', async () => {
    const db = sqliteD1();
    const { room, sequence } = await roomWith(db);
    expect(await room.acceptPosted('D', 't1', Uint8Array.of(9, 9, 9))).toBe('decode');
    expect(await room.acceptPosted('D', 'c', TextDocumentState.fromBody(Body.of('x')))).toBe(
      'wrong-kind',
    );
    expect(sequence).not.toHaveBeenCalled();
  });

  // live-editing-and-storage.md "Storage": reading merges the log, and merging many small updates grows faster than
  // their count, so a log of keystrokes is folded long before it passes its size.
  it('compacts the log once it holds its count of updates', async () => {
    const db = sqliteD1();
    const { room } = await roomWith(db);
    const sender = {
      ws,
      presenceId: 'p1',
      documentId: 'D',
      level: 'edit' as const,
      adderKey: null,
    };
    const doc = TextDocumentState.load();
    const updates: Uint8Array[] = [];
    doc.on('update', (u: Uint8Array) => updates.push(u));
    TextDocumentState.replaceBody(doc, Body.of(''));
    for (let i = 0; i < TEXT_DOCUMENT_LOG_UPDATES + 1; i++)
      TextDocumentState.replaceBody(doc, Body.of('x'.repeat(i + 1)));
    for (const update of updates.slice(-TEXT_DOCUMENT_LOG_UPDATES - 1))
      await room.accept(sender, {
        kind: 'text-document',
        tabId: 't1',
        update: base64OfBytes(update),
      });
    const rows = db.sql.prepare('SELECT COUNT(*) AS n FROM text_document_updates').get() as {
      n: number;
    };
    expect(rows.n).toBeLessThanOrEqual(1);
  });

  // live-editing-and-storage.md "Refused edits": refused whole, the sender alone told which limit.
  it('refuses a frame past the characters, storing nothing and telling only the sender', async () => {
    const db = sqliteD1();
    const { room, sequence, sendTo } = await roomWith(db);
    db.sql
      .prepare(
        `INSERT OR REPLACE INTO text_document_digest (tab_id, characters, words, pages, has_content, state_bytes, written_at)
         VALUES ('t1', ?, 0, 1, 1, 0, 1)`,
      )
      .run(TEXT_DOCUMENT_MAX_CHARS);
    const sender = {
      ws,
      presenceId: 'p1',
      documentId: 'D',
      level: 'edit' as const,
      adderKey: null,
    };
    expect(await room.accept(sender, frame('t1', 'x'))).toBe(false);
    expect(await storedUpdates(db.env, 't1')).toEqual([]);
    expect(sequence).not.toHaveBeenCalled();
    expect(sendTo).toHaveBeenCalledWith(ws, {
      kind: 'op',
      from: 'system',
      op: { kind: 'text-document-refused', tabId: 't1', limit: 'characters' },
    });
    expect(await room.acceptPosted('D', 't1', TextDocumentState.fromBody(Body.of('y')))).toBe(
      'characters',
    );
  });

  it('compacts the log when the door’s updates fill it', async () => {
    const db = sqliteD1();
    const { room } = await roomWith(db);
    const doc = TextDocumentState.load();
    const updates: Uint8Array[] = [];
    doc.on('update', (u: Uint8Array) => updates.push(u));
    for (let i = 0; i < TEXT_DOCUMENT_LOG_UPDATES + 1; i++)
      TextDocumentState.replaceBody(doc, Body.of('x'.repeat(i + 1)));
    for (const update of updates) expect(await room.acceptPosted('D', 't1', update)).toBe('stored');
    const rows = db.sql.prepare('SELECT COUNT(*) AS n FROM text_document_updates').get() as {
      n: number;
    };
    expect(rows.n).toBeLessThan(TEXT_DOCUMENT_LOG_UPDATES);
  });

  it('stores nothing sent by the door where the room has no storage', async () => {
    const room = new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
      env: undefined,
      enqueue: (step) => step(),
      sequence: () => 0,
      sendTo: () => {},
      position: () => ({ epoch: 'e', seq: 0 }),
    });
    expect(await room.acceptPosted('D', 't1', TextDocumentState.fromBody(Body.of('y')))).toBe(
      'no-store',
    );
  });

  it('reads only a whole frame', () => {
    expect(liveTabFrameOf(TEXT_DOCUMENT_LIVE_TAB, null)).toBeNull();
    expect(liveTabFrameOf(TEXT_DOCUMENT_LIVE_TAB, { kind: 'el' })).toBeNull();
    expect(
      liveTabFrameOf(TEXT_DOCUMENT_LIVE_TAB, { kind: 'text-document', tabId: 1, update: '' }),
    ).toBeNull();
  });
});

// kinds-outside-the-canvas.md "Live state", "The level an update asks": a kind that reads no level asks an Editor.
describe('a text document frame from a level too low', () => {
  it.each(['participate', 'view'] as const)(
    'refuses a frame from %s whole, telling the sender alone',
    async (level) => {
      const db = sqliteD1();
      const { room, sequence, sendTo } = await roomWith(db);
      const sender = { ws, presenceId: 'p1', documentId: 'D', level, adderKey: 'k-ada' };
      expect(await room.accept(sender, frame('t1', 'x'))).toBe(false);
      expect(await storedUpdates(db.env, 't1')).toEqual([]);
      expect(sequence).not.toHaveBeenCalled();
      expect(sendTo).toHaveBeenCalledWith(ws, {
        kind: 'op',
        from: 'system',
        op: { kind: 'text-document-refused', tabId: 't1', name: 'level_too_low' },
      });
      expect(
        await room.acceptPosted('D', 't1', TextDocumentState.fromBody(Body.of('y')), { level }),
      ).toBe('level');
    },
  );
});

// review.md "How a comment is kept": a Participant's update touching only its own comments is relayed; one in another's
// name, or from a session with no key, is refused whole.
describe("a Participant's comment on a text document", () => {
  const commentFrame = (key: string) => {
    const doc = TextDocumentState.load();
    LiveThreads.begin(
      doc,
      {
        id: 'th',
        tab: 't.0',
        ...LiveThreads.anchorFor(TextDocumentState.body(doc), 0, 1),
        quote: '',
        comment: {
          id: 'c1',
          text: 'A thought',
          at: 1,
          author: { key, name: 'Ada', colour: '#000' },
        },
      },
      'me',
    );
    return {
      kind: 'text-document',
      tabId: 't1',
      update: base64OfBytes(TextDocumentState.encode(doc)),
    };
  };

  it("stores and relays a comment in the sender's own name", async () => {
    const db = sqliteD1();
    const { room, sequence } = await roomWith(db);
    const sender = {
      ws,
      presenceId: 'p1',
      documentId: 'D',
      level: 'participate' as const,
      adderKey: 'k-ada',
    };
    expect(await room.accept(sender, commentFrame('k-ada'))).toBe(true);
    expect(await storedUpdates(db.env, 't1')).toHaveLength(1);
    expect(sequence).toHaveBeenCalled();
  });

  it.each<[string, string | null, string]>([
    ["in another's name", 'k-ada', 'k-ben'],
    ['from a session with no key', null, 'k-ada'],
  ])('refuses a comment %s whole', async (_case, adderKey, author) => {
    const db = sqliteD1();
    const { room, sendTo } = await roomWith(db);
    const sender = {
      ws,
      presenceId: 'p1',
      documentId: 'D',
      level: 'participate' as const,
      adderKey,
    };
    expect(await room.accept(sender, commentFrame(author), 7)).toBe(false);
    expect(await storedUpdates(db.env, 't1')).toEqual([]);
    // The answer names the op it refuses, so the page knows which of its changes to let go.
    expect(sendTo).toHaveBeenCalledWith(ws, {
      kind: 'op',
      from: 'system',
      op: { kind: 'text-document-refused', tabId: 't1', name: 'level_too_low', ref: 7 },
    });
  });
});

// review.md "How a suggestion is kept": a Participant's update to the writing that is only its own suggestion is relayed;
// one in another's name is refused whole.
describe("a Participant's suggestion on a text document", () => {
  const written = TextDocumentState.fromBody(Body.of('quarterly'));
  /** A Participant's insertion before the Editor's text, in `key`'s name. */
  const suggestionFrame = (key: string) => {
    const doc = TextDocumentState.load([written]);
    const paragraph = TextDocumentState.body(doc).get(0) as unknown as { get(i: number): unknown };
    const text = paragraph.get(0) as { insert(at: number, text: string, marks: object): void };
    text.insert(0, 'new ', {
      [INSERTION_MARK]: { id: 's1', at: 1, author: { key, name: 'Ada', colour: '#000' } },
    });
    return {
      kind: 'text-document',
      tabId: 't1',
      update: base64OfBytes(TextDocumentState.encode(doc)),
    };
  };
  const sender = {
    ws,
    presenceId: 'p1',
    documentId: 'D',
    level: 'participate' as const,
    adderKey: 'k-ada',
  };
  const editor = { ...sender, presenceId: 'p0', level: 'edit' as const };
  const editorFrame = { kind: 'text-document', tabId: 't1', update: base64OfBytes(written) };

  it("stores and relays a suggestion in the sender's own name", async () => {
    const db = sqliteD1();
    const { room } = await roomWith(db);
    expect(await room.accept(editor, editorFrame)).toBe(true);
    expect(await room.accept(sender, suggestionFrame('k-ada'))).toBe(true);
    expect(await storedUpdates(db.env, 't1')).toHaveLength(2);
  });

  it("refuses a suggestion in another's name whole", async () => {
    const db = sqliteD1();
    const { room } = await roomWith(db);
    expect(await room.accept(editor, editorFrame)).toBe(true);
    expect(await room.accept(sender, suggestionFrame('k-ben'))).toBe(false);
    expect(await storedUpdates(db.env, 't1')).toHaveLength(1);
  });
});

describe('the role gate on text document edits', () => {
  const op = frame('t1', 'x');
  it('hands a live tab’s frame to the room’s own check, with the sender’s level', () => {
    expect(gateClientOp(op, { role: 'edit', tabScope: null, key: undefined })).toEqual({
      kind: 'live-tab',
      level: 'edit',
    });
    expect(gateClientOp(op, { role: 'participate', tabScope: null, key: 'k' })).toEqual({
      kind: 'live-tab',
      level: 'participate',
    });
    expect(gateClientOp(op, { role: 'view', tabScope: null, key: undefined })).toEqual({
      kind: 'live-tab',
      level: 'view',
    });
    expect(gateClientOp(op, { role: 'nonsense', tabScope: null, key: undefined })).toEqual({
      kind: 'live-tab',
      level: 'view',
    });
  });

  it('keeps a tab-scoped Editor to its own tab', () => {
    expect(gateClientOp(op, { role: 'edit', tabScope: 'other', key: undefined })).toEqual({
      kind: 'drop',
    });
  });
});

// docs/specs/034-text-documents/live-editing-and-storage.md "Who changed what": the keeper hears of each stored update.
describe('a text document update, once stored', () => {
  async function heard() {
    const db = sqliteD1();
    // The document and its text document tab, as the other tests make them.
    await roomWith(db);
    const stored = vi.fn(async () => {});
    const sequence = vi.fn(() => 7);
    const room = new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
      env: db.env,
      enqueue: (step) => step(),
      sequence,
      sendTo: vi.fn(),
      position: () => ({ epoch: 'e', seq: 0 }),
      stored,
    });
    return { db, room, stored, sequence };
  }

  it('tells the keeper its sender, with the name and colour they write under', async () => {
    const { room, stored } = await heard();
    const op = frame('t1', 'Typed');
    const sender = {
      ws,
      presenceId: 'p1',
      documentId: 'D',
      level: 'edit' as const,
      adderKey: 'k1',
      author: { name: 'Ada', color: '#1a73e8' },
    };
    await room.accept(sender, op);
    expect(stored).toHaveBeenCalledWith({ documentId: 'D', tabId: 't1' }, expect.any(Uint8Array), {
      key: 'k1',
      name: 'Ada',
      color: '#1a73e8',
    });
  });

  it('tells the keeper of a sender whose presence shows no name or colour', async () => {
    const { room, stored } = await heard();
    const sender = {
      ws,
      presenceId: 'p1',
      documentId: 'D',
      level: 'edit' as const,
      adderKey: 'k1',
    };
    await room.accept(sender, frame('t1', 'Typed'));
    expect(stored).toHaveBeenCalledWith({ documentId: 'D', tabId: 't1' }, expect.any(Uint8Array), {
      key: 'k1',
      name: null,
      color: null,
    });
  });

  it('refuses to store the room’s own update where the room has no storage', async () => {
    const room = new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
      env: undefined,
      enqueue: (step) => step(),
      sequence: vi.fn(() => 7),
      sendTo: vi.fn(),
      position: () => ({ epoch: 'e', seq: 0 }),
    });
    await expect(
      room.storeAndRelay('D', 't1', TextDocumentState.fromBody(Body.of('x'))),
    ).rejects.toThrow(/no store/);
  });

  it('tells the keeper nothing of a refused update', async () => {
    const { room, stored } = await heard();
    const sender = {
      ws,
      presenceId: 'p1',
      documentId: 'D',
      level: 'view' as const,
      adderKey: null,
    };
    await room.accept(sender, frame('t1', 'x'));
    expect(stored).not.toHaveBeenCalled();
  });

  it('tells the keeper of a door update by its sender’s key alone', async () => {
    const { room, stored } = await heard();
    await room.acceptPosted('D', 't1', TextDocumentState.fromBody(Body.of('Pasted')), {
      adderKey: 'k2',
    });
    expect(stored).toHaveBeenCalledWith({ documentId: 'D', tabId: 't1' }, expect.any(Uint8Array), {
      key: 'k2',
      name: null,
      color: null,
    });
  });

  it('stores and relays the room’s own update without telling the keeper', async () => {
    const { db, room, stored, sequence } = await heard();
    const update = TextDocumentState.fromBody(Body.of('Restored'));
    await room.storeAndRelay('D', 't1', update);
    expect(await storedUpdates(db.env, 't1')).toHaveLength(1);
    const op = { kind: 'text-document', tabId: 't1', update: base64OfBytes(update) };
    expect(sequence).toHaveBeenCalledWith('system', op, undefined, expect.anything());
    expect(stored).not.toHaveBeenCalled();
  });
});

// live-editing-and-storage.md "A Viewer's copy": the copy is made ready before each stored update and given it after,
// and what it answers is sequenced for Viewers beside the op.
describe("a text document update, for a Viewer's copy", () => {
  async function watched(answer: unknown) {
    const db = sqliteD1();
    await roomWith(db);
    const calls: string[] = [];
    const sequence = vi.fn(() => 7);
    const viewers = {
      ready: vi.fn(async () => {
        calls.push(`ready stored=${(await storedUpdates(db.env, 't1')).length}`);
      }),
      relay: vi.fn(async () => {
        calls.push(`relay stored=${(await storedUpdates(db.env, 't1')).length}`);
        return answer;
      }),
    };
    const room = new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
      env: db.env,
      enqueue: (step) => step(),
      sequence,
      sendTo: vi.fn(),
      position: () => ({ epoch: 'e', seq: 0 }),
      viewers,
    });
    return { room, sequence, viewers, calls };
  }
  const editor = {
    ws,
    presenceId: 'p1',
    documentId: 'D',
    level: 'edit' as const,
    adderKey: 'k1',
  };

  it('readies the copy before a frame is stored, and sequences its answer beside the frame', async () => {
    const answer = { kind: 'text-document', tabId: 't1', update: 'AA==', viewerCopy: 'c1' };
    const { room, sequence, viewers, calls } = await watched(answer);
    const op = frame('t1', 'Typed');
    await room.accept(editor, op);
    expect(calls).toEqual(['ready stored=0', 'relay stored=0']);
    expect(viewers.relay).toHaveBeenCalledWith(
      { documentId: 'D', tabId: 't1' },
      expect.any(Uint8Array),
    );
    expect(sequence).toHaveBeenCalledWith('p1', op, ws, expect.objectContaining({ view: answer }));
  });

  it('sequences null for Viewers when the copy gains nothing, for the door and the room alike', async () => {
    const { room, sequence, calls } = await watched(null);
    await room.acceptPosted('D', 't1', TextDocumentState.fromBody(Body.of('Pasted')));
    await room.storeAndRelay('D', 't1', TextDocumentState.fromBody(Body.of('Restored')));
    expect(calls).toEqual(['ready stored=0', 'relay stored=1', 'ready stored=1', 'relay stored=2']);
    expect(
      sequence.mock.calls.map((c) => (c as unknown as [string, unknown, unknown, object])[3]),
    ).toEqual([expect.objectContaining({ view: null }), expect.objectContaining({ view: null })]);
  });

  it('readies nothing for an update it refuses', async () => {
    const { room, viewers } = await watched(null);
    await room.accept({ ...editor, level: 'view' }, frame('t1', 'x'));
    expect(viewers.ready).not.toHaveBeenCalled();
  });
});

// review.md "Notifications" (Batches): a tab's notification window is opened before an update is stored, from a socket,
// the door and the room alike, so it notes what the tab held just before.
describe('a text document update, for its notification window', () => {
  it('tells the window before each update is stored', async () => {
    const db = sqliteD1();
    await roomWith(db);
    const calls: string[] = [];
    const notices = {
      ready: vi.fn(async (place: { documentId: string; tabId: string }) => {
        calls.push(`${place.tabId} stored=${(await storedUpdates(db.env, 't1')).length}`);
      }),
    };
    const room = new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
      env: db.env,
      enqueue: (step) => step(),
      sequence: vi.fn(() => 1),
      sendTo: vi.fn(),
      position: () => ({ epoch: 'e', seq: 0 }),
      notices,
    });
    await room.accept(
      { ws, presenceId: 'p1', documentId: 'D', level: 'edit', adderKey: 'k1' },
      frame('t1', 'Typed'),
    );
    await room.storeAndRelay('D', 't1', TextDocumentState.fromBody(Body.of('Restored')));
    expect(calls).toEqual(['t1 stored=0', 't1 stored=1']);
  });
});

describe('what a room gathered', () => {
  it('is let go where no store is bound', async () => {
    const enqueue = vi.fn();
    const room = new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
      env: undefined,
      enqueue,
      sequence: vi.fn(() => 1),
      sendTo: vi.fn(),
      position: () => ({ epoch: 'e', seq: 0 }),
    });
    await room.storeGathered();
    expect(room.isGathering).toBe(false);
    expect(enqueue).not.toHaveBeenCalled();
  });
});

// docs/specs/006-document/locked-tabs.md: once its tab is locked, a live tab takes comments and nothing else from
// anyone, but what was on its way as the lock went out.
describe('a locked live tab', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const editor = {
    ws,
    presenceId: 'p1',
    documentId: 'D',
    level: 'edit' as const,
    adderKey: 'k-ada',
  };
  const setLock = (db: SqliteD1, locked: boolean) =>
    db.sql
      .prepare(
        `UPDATE tabs SET data = json_set(data, '$.locked', json('${locked}')), rev = rev + 1 WHERE id = 't1'`,
      )
      .run();
  const comment = (base: Uint8Array, client?: number, text = 'A thought') => {
    const doc = TextDocumentState.load([base]);
    if (client !== undefined) doc.clientID = client;
    const before = TextDocumentState.stateVectorOf(base);
    LiveThreads.begin(
      doc,
      {
        id: 'th',
        tab: 't.0',
        ...LiveThreads.anchorFor(TextDocumentState.body(doc), 0, 1),
        quote: '',
        comment: {
          id: 'c1',
          text,
          at: 1,
          author: { key: 'k-ada', name: 'Ada', colour: '#000' },
        },
      },
      'me',
    );
    return {
      kind: 'text-document',
      tabId: 't1',
      update: base64OfBytes(TextDocumentState.since(TextDocumentState.encode(doc), before)),
    };
  };

  it('refuses an Editor’s writing, telling them why, and stores nothing', async () => {
    const db = sqliteD1();
    const { room, sequence, sendTo } = await roomWith(db);
    setLock(db, true);
    expect(await room.accept(editor, frame('t1', 'More'))).toBe(false);
    expect(await storedUpdates(db.env, 't1')).toEqual([]);
    expect(sequence).not.toHaveBeenCalled();
    expect(sendTo).toHaveBeenCalledWith(ws, {
      kind: 'op',
      from: 'system',
      op: { kind: 'text-document-refused', tabId: 't1', name: 'tab_locked' },
    });
  });

  it('refuses writing sent by the door', async () => {
    const db = sqliteD1();
    const { room } = await roomWith(db);
    setLock(db, true);
    const update = TextDocumentState.fromBody(Body.of('More'));
    expect(await room.acceptPosted('D', 't1', update)).toBe('locked');
  });

  it.each(['edit', 'participate'] as const)('takes a comment at the level %s', async (level) => {
    const db = sqliteD1();
    const { room } = await roomWith(db);
    const base = TextDocumentState.fromBody(Body.of('Agreed'));
    expect(await room.acceptPosted('D', 't1', base)).toBe('stored');
    setLock(db, true);
    expect(await room.accept({ ...editor, level }, comment(base))).toBe(true);
    expect(await storedUpdates(db.env, 't1')).toHaveLength(2);
  });

  it('refuses, untold, a change to a thread it has not received', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = sqliteD1();
    const { room, sendTo } = await roomWith(db);
    const base = TextDocumentState.fromBody(Body.of('Agreed'));
    expect(await room.acceptPosted('D', 't1', base)).toBe('stored');
    setLock(db, true);
    const doc = TextDocumentState.load([base, bytesOfBase64(comment(base).update)!]);
    const before = TextDocumentState.stateVectorOf(TextDocumentState.encode(doc));
    LiveThreads.resolve(doc, 'th', true, 'me');
    const resolved = TextDocumentState.since(TextDocumentState.encode(doc), before);
    const op = { kind: 'text-document', tabId: 't1', update: base64OfBytes(resolved) };
    expect(await room.accept(editor, op)).toBe(false);
    expect(await storedUpdates(db.env, 't1')).toHaveLength(1);
    expect(sendTo).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      '[text-document] update-refused document=D tab=t1 reason=unreadable',
    );
  });

  it('refuses a comment under a client id that is somebody else’s', async () => {
    const db = sqliteD1();
    const { room, sendTo } = await roomWith(db);
    const base = TextDocumentState.fromBody(Body.of('Agreed'));
    await room.acceptPosted('D', 't1', base);
    setLock(db, true);
    expect(await room.accept(editor, comment(base, 1111))).toBe(true);
    const other = { ...editor, presenceId: 'p2', adderKey: 'k-bob' };
    expect(await room.accept(other, comment(base, 1111, 'Another thought'))).toBe(false);
    expect(sendTo).toHaveBeenCalledWith(ws, {
      kind: 'op',
      from: 'system',
      op: { kind: 'text-document-refused', tabId: 't1', name: 'change_id_taken', client: 1111 },
    });
  });

  it('refuses a Viewer for the level, not for the lock', async () => {
    const db = sqliteD1();
    const { room } = await roomWith(db);
    setLock(db, true);
    const update = TextDocumentState.fromBody(Body.of('More'));
    expect(await room.acceptPosted('D', 't1', update, { level: 'view' })).toBe('level');
  });

  it('takes what was on its way for a while after the lock is stored, and nothing after', async () => {
    vi.useFakeTimers();
    const db = sqliteD1();
    const { room } = await roomWith(db);
    setLock(db, true);
    room.lockStored('t1');
    vi.advanceTimersByTime(LOCK_SETTLES_MS - 1);
    expect(await room.accept(editor, frame('t1', 'Last words'))).toBe(true);
    vi.advanceTimersByTime(1);
    expect(await room.accept(editor, frame('t1', 'Too late'))).toBe(false);
  });

  it('takes writing again once it is unlocked', async () => {
    const db = sqliteD1();
    const { room } = await roomWith(db);
    setLock(db, true);
    setLock(db, false);
    expect(await room.accept(editor, frame('t1', 'More'))).toBe(true);
  });
});
