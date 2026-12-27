// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import * as Y from 'yjs';
import type { LiveTabRefusal } from '@livedoc/api-schema';
import { touchedRoots } from '@livedoc/live-updates';
import { bytesOfBase64 } from '@livedoc/office-packages';
import { LiveThreads, TEXT_DOCUMENT_FRAME_CHARS, TextDocumentState } from '@livedoc/text-documents';
import type { RoomAnswer } from '@/lib/api/room';
import { ApiError } from '@/lib/api-client';
import { openRoomYjs, type RoomYjsBinding } from '@/lib/text-document/room-yjs-provider';
import type { CopyKey, TextDocumentCopy } from '@/lib/text-document/text-document-copies';
import { TextDocumentBus } from '@/lib/text-document/text-document-bus';
import type { LiveTabPast } from './live-tab-settling';

// docs/specs/006-document/kinds-outside-the-canvas.md "A change the room refuses": a room that judges each update as
// the real one does (refused whole, or left unanswered where it stands on one that was) and a browser's copies.

const ADA = { key: 'k-ada', name: 'Ada', colour: '#0284c7' };

function harness(why: LiveTabRefusal = 'level_too_low') {
  const stored: Uint8Array[] = [TextDocumentState.seed()];
  const copies = new Map<string, TextDocumentCopy>();
  const idOf = (key: CopyKey) => `${key.documentId}/${key.tabId}`;
  const state = () => Y.mergeUpdates(stored);
  const room = { answers: true, locked: false };
  const judge = (update: Uint8Array): RoomAnswer => {
    if (!room.answers) return 'unanswered';
    const doc = TextDocumentState.load([state()]);
    if (touchedRoots(doc, update) === 'unreadable') return 'unanswered';
    if (room.locked) return { refused: 'tab_locked' };
    if (words(doc).includes('NO')) return { refused: why };
    stored.push(update);
    return 'taken';
  };
  const offer = vi.fn(async (op: { update: string }) => judge(bytesOfBase64(op.update)!));
  const post = vi.fn(async (update: Uint8Array) => {
    if (typeof judge(update) === 'object') throw new ApiError('update', 403, 'level_too_low');
  });
  const open = (past?: LiveTabPast) =>
    openRoomYjs({
      documentId: 'D',
      tabId: 't1',
      canEdit: true,
      offer,
      post,
      ...(past ? { past } : {}),
      loadState: async () => state(),
      loadSince: async (vector) => ({
        update: TextDocumentState.since(state(), vector),
        stateVector: TextDocumentState.stateVectorOf(state()),
      }),
      copies: {
        read: async (key) => copies.get(idOf(key)) ?? null,
        write: async (copy) => void copies.set(idOf(copy), copy),
        remove: async (key) => void copies.delete(idOf(key)),
      },
      saveDelayMs: 0,
    });
  const copy = () => copies.get('D/t1') ?? null;
  return {
    open,
    offer,
    post,
    stored,
    copies,
    copy,
    room,
    roomReads: () => words(roomDoc()),
    roomDoc,
  };
  function roomDoc() {
    return TextDocumentState.load([state()]);
  }
}

const runOf = (doc: Y.Doc) => {
  const body = TextDocumentState.body(doc);
  const paragraph = body.get(0) as Y.XmlElement;
  if (paragraph.length === 0) paragraph.insert(0, [new Y.XmlText()]);
  return paragraph.get(0) as Y.XmlText;
};
const words = (doc: Y.Doc) =>
  TextDocumentState.body(doc)
    .toArray()
    .map((p) =>
      (p as Y.XmlElement)
        .toArray()
        .map((text) => (text as Y.XmlText).toJSON())
        .join(''),
    )
    .join('|');
const write = ({ doc }: RoomYjsBinding, text: string, at = runOf(doc).length) =>
  runOf(doc).insert(at, text);
const settled = () => new Promise((resolve) => setTimeout(resolve, 15));

/** The binding as its surface holds it: opened again each time the room refuses. */
async function held(h: ReturnType<typeof harness>) {
  const page = { binding: await h.open(), renewals: 0 };
  const watch = () => {
    const refused = page.binding;
    refused.onRefused(() => {
      void h.open(refused.past()).then((next) => {
        page.binding = next;
        page.renewals += 1;
        watch();
      });
    });
  };
  watch();
  bindings.push(page);
  return page;
}
let bindings: { binding: RoomYjsBinding }[] = [];

beforeEach(() => TextDocumentBus.connected());
afterEach(() => {
  for (const { binding } of bindings) binding.close();
  bindings = [];
  TextDocumentBus.disconnected();
});

// docs/specs/006-document/locked-tabs.md "Somebody who is typing": what a text document wrote after its lock.
describe('changes a locked tab keeps out of a text document', () => {
  async function lockedWhileAway() {
    const h = harness();
    const page = await held(h);
    write(page.binding, 'Agreed.');
    await settled();
    TextDocumentBus.disconnected();
    write(page.binding, ' And');
    write(page.binding, ' more.');
    h.room.locked = true;
    TextDocumentBus.connected();
    await settled();
    return { h, page };
  }

  it('stay in the page and its copy, are said to wait, and go out after the unlock', async () => {
    const { h, page } = await lockedWhileAway();
    const told = vi.fn();
    page.binding.onWaitsForUnlock(told);
    await settled();
    expect(told).toHaveBeenCalledTimes(1);
    expect(page.renewals).toBe(0);
    expect(page.binding.dropped.get()).toBeNull();
    expect(h.roomReads()).toBe('Agreed.');
    expect(words(page.binding.doc)).toBe('Agreed. And more.');
    expect(h.copy()).not.toBeNull();

    h.room.locked = false;
    TextDocumentBus.resync('t1');
    await settled();
    expect(h.roomReads()).toBe('Agreed. And more.');
    expect(h.copy()).toBeNull();
    const later = vi.fn();
    page.binding.onWaitsForUnlock(later);
    await settled();
    expect(later).not.toHaveBeenCalled();
  });

  it('wait through a page opened again while it is locked', async () => {
    const { h, page } = await lockedWhileAway();
    page.binding.close();
    await page.binding.settled();
    const again = await held(h);
    const told = vi.fn();
    again.binding.onWaitsForUnlock(told);
    await settled();
    expect(told).toHaveBeenCalled();
    expect(words(again.binding.doc)).toBe('Agreed. And more.');
    h.room.locked = false;
    TextDocumentBus.resync('t1');
    await settled();
    expect(h.roomReads()).toBe('Agreed. And more.');
  });

  it('are asked once each, never again and again', async () => {
    const h = harness();
    const page = await held(h);
    write(page.binding, 'Agreed.');
    await settled();
    h.offer.mockClear();
    h.room.locked = true;
    write(page.binding, ' Late.');
    await settled();
    expect(h.offer).toHaveBeenCalledTimes(1);
    expect(page.binding.saveFacts.get().pending).toBe(true);
  });

  it('wait too where the door is the one that says so', async () => {
    const h = harness();
    const page = await held(h);
    h.room.locked = true;
    h.post.mockRejectedValue(new ApiError('update', 409, 'tab_locked'));
    write(page.binding, 'a'.repeat(TEXT_DOCUMENT_FRAME_CHARS));
    await settled();
    expect(page.renewals).toBe(0);
    expect(words(page.binding.doc)).toHaveLength(TEXT_DOCUMENT_FRAME_CHARS);
    expect(page.binding.saveFacts.get().failed).toBe(false);
  });

  it('wait when the lock comes while another refusal is settled', async () => {
    const h = harness();
    const page = await held(h);
    write(page.binding, 'NO');
    h.room.locked = true;
    write(page.binding, ' Kept.');
    await settled();
    expect(page.renewals).toBe(1);
    expect(words(page.binding.doc)).toBe(' Kept.');
    expect(page.binding.dropped.get()?.words).toEqual(['NO']);
    h.room.locked = false;
    TextDocumentBus.resync('t1');
    await settled();
    expect(h.roomReads()).toBe(' Kept.');
  });
});

describe('a change the room refuses', () => {
  it('is gone from the page and its copy, and the next one is stored', async () => {
    const h = harness();
    const page = await held(h);
    write(page.binding, 'Costs fell.');
    await settled();
    write(page.binding, ' NO');
    await settled();
    write(page.binding, ' Rent rose.');
    await settled();
    expect(h.roomReads()).toBe('Costs fell. Rent rose.');
    expect(words(page.binding.doc)).toBe('Costs fell. Rent rose.');
    expect(page.binding.saveFacts.get()).toEqual({ pending: false, failed: false });
    expect(page.binding.dropped.get()).toEqual({ refusal: 'level_too_low', words: [' NO'] });
    // Only what its author has not put away is kept, and none of it is sent at the next open.
    expect(Y.decodeUpdate(h.copy()!.update).structs).toEqual([]);
    page.binding.dropped.putAway();
    await settled();
    expect(h.copy()).toBeNull();
  });

  it('takes nothing along that was written before the page heard of it', async () => {
    const h = harness();
    const page = await held(h);
    write(page.binding, 'Costs.');
    await settled();
    write(page.binding, ' NO');
    write(page.binding, 'The ', 0);
    write(page.binding, '?');
    LiveThreads.begin(
      page.binding.doc,
      {
        id: 'th1',
        tab: 't.0',
        ...LiveThreads.anchorFor(runOf(page.binding.doc), 4, 9),
        quote: 'Costs',
        comment: { id: 'c1', text: 'Which?', at: 1, author: ADA },
      },
      null,
    );
    await settled();
    expect(h.roomReads()).toBe('The Costs.?');
    const [thread] = LiveThreads.read(h.roomDoc());
    expect(thread!.comments[0]!.text).toBe('Which?');
    expect(words(page.binding.doc)).toBe('The Costs.?');
  });

  it('is found among everything written while the room was away, by the changes one by one', async () => {
    const h = harness();
    const page = await held(h);
    TextDocumentBus.disconnected();
    for (let i = 0; i < 40; i += 1) write(page.binding, i === 17 || i === 30 ? '[NO]' : `${i},`);
    await settled();
    TextDocumentBus.connected();
    await settled();
    const kept = Array.from({ length: 40 }, (_, i) => (i === 17 || i === 30 ? '' : `${i},`));
    expect(h.roomReads()).toBe(kept.join(''));
    expect(page.renewals).toBe(1);
    expect(page.binding.dropped.get()?.words).toEqual(['[NO]', '[NO]']);
    // By halves, not one by one.
    expect(h.offer.mock.calls.length).toBeLessThan(30);
  });

  it('left in a copy by an earlier visit goes, and the rest of the copy is stored', async () => {
    const h = harness();
    const first = await h.open();
    TextDocumentBus.disconnected();
    write(first, 'Kept. ');
    write(first, 'NO ');
    write(first, 'Kept too.');
    first.close();
    await first.settled();
    // The paragraph's own text, and the three written in it.
    expect(h.copy()?.steps).toHaveLength(4);
    TextDocumentBus.connected();
    const page = await held(h);
    await settled();
    expect(h.roomReads()).toBe('Kept. Kept too.');
    expect(page.binding.dropped.get()?.words).toEqual(['NO ']);
  });

  it('in a copy that tells no change apart goes with the whole of it, its words given back', async () => {
    const h = harness();
    const first = await h.open();
    TextDocumentBus.disconnected();
    write(first, 'All of it. NO');
    first.close();
    await first.settled();
    const { steps: _steps, ...before } = h.copy()!;
    h.copies.set('D/t1', before);
    TextDocumentBus.connected();
    const page = await held(h);
    await settled();
    expect(h.roomReads()).toBe('');
    expect(page.binding.dropped.get()?.words).toEqual(['All of it. NO']);
    write(page.binding, 'Again.');
    await settled();
    expect(h.roomReads()).toBe('Again.');
  });

  it('is told again on the next visit until it is put away', async () => {
    const h = harness();
    const page = await held(h);
    write(page.binding, 'NO');
    await settled();
    page.binding.close();
    await page.binding.settled();
    const next = await held(h);
    await settled();
    expect(next.binding.dropped.get()?.words).toEqual(['NO']);
    expect(words(next.binding.doc)).toBe('');
    next.binding.dropped.putAway();
    await settled();
    expect((await held(h)).binding.dropped.get()).toBeNull();
  });

  it('found by two browser tabs in one copy puts the rest of it in the document once', async () => {
    const h = harness();
    const first = await h.open();
    TextDocumentBus.disconnected();
    write(first, 'Once. ');
    write(first, 'NO');
    first.close();
    await first.settled();
    TextDocumentBus.connected();
    await Promise.all([held(h), held(h)]);
    await settled();
    expect(h.roomReads()).toBe('Once. ');
  });

  it('waits with the rest while the room does not answer, and is settled once it does', async () => {
    const h = harness();
    const page = await held(h);
    write(page.binding, 'NO');
    h.room.answers = false;
    write(page.binding, ' later');
    await settled();
    write(page.binding, ' still');
    await settled();
    expect(h.roomReads()).toBe('');
    h.room.answers = true;
    TextDocumentBus.disconnected();
    TextDocumentBus.connected();
    await settled();
    expect(h.roomReads()).toBe(' later still');
    expect(words(page.binding.doc)).toBe(' later still');
  });

  it('sent by the door for its size goes too, by the door’s own refusal', async () => {
    const h = harness();
    const page = await held(h);
    write(page.binding, `NO${'x'.repeat(TEXT_DOCUMENT_FRAME_CHARS)}`);
    await settled();
    write(page.binding, 'Short.');
    await settled();
    expect(h.post).toHaveBeenCalled();
    expect(h.roomReads()).toBe('Short.');
    expect(page.binding.saveFacts.get()).toEqual({ pending: false, failed: false });
  });

  it('is told to a surface that listens only after the refusal', async () => {
    const h = harness();
    const binding = await h.open();
    bindings.push({ binding });
    write(binding, 'NO');
    await settled();
    const refused = vi.fn();
    binding.onRefused(refused);
    await settled();
    expect(refused).toHaveBeenCalledExactlyOnceWith('level_too_low');
  });

  it('past a limit is dropped as any other, and says which limit', async () => {
    const h = harness('characters');
    const page = await held(h);
    write(page.binding, 'NO');
    await settled();
    expect(page.binding.dropped.get()?.refusal).toBe('characters');
    write(page.binding, 'Fits.');
    await settled();
    expect(h.roomReads()).toBe('Fits.');
  });
});
