// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { changeEnds, LivePast, overlapsHeld, readChanges } from '@livedoc/live-updates';
import { base64OfBytes, bytesOfBase64 } from '@livedoc/office-packages';
import { ApiError } from '@/lib/api/core';
import { markBrowserAccount } from '@/lib/browser-account';
import { liveTabBus } from './live-tab-bus';
import { forgetLiveTabCopies, type CopyKey, type LiveTabCopy } from './live-tab-copies';
import {
  openLiveTabRoom,
  type LiveTabClientKind,
  type LiveTabFrame,
  type LiveTabOpenRoomBinding,
} from './live-tab-room-binding';

// docs/specs/006-document/kinds-outside-the-canvas.md "Whose id a change is under": a change refused for its id, or
// kept in a copy the room has since written over, is made again under a fresh one, and no word of it is lost.

const bus = liveTabBus<string>('[test]');
const load = (updates: readonly Uint8Array[]): Y.Doc => {
  const doc = new Y.Doc({ gc: false });
  for (const update of updates) Y.applyUpdate(doc, update);
  return doc;
};
const KIND: LiveTabClientKind<'test'> = {
  frame: 'test',
  tag: '[test]',
  frameChars: 400,
  localSaveMs: 0,
  bus,
  load,
};

/** A room that keeps whose each id is and what it holds, one page on it, and what its browser keeps. */
function harness(
  opts: { keepsCopies?: boolean; clears?: boolean; beforeReopening?: () => void } = {},
) {
  const stored: Uint8Array[] = [];
  const foreign = new Set<number>();
  const copies = new Map<string, LiveTabCopy>();
  const id = (key: CopyKey) => `${key.documentId}/${key.tabId}`;
  const state = () => Y.mergeUpdates([Y.encodeStateAsUpdate(new Y.Doc()), ...stored]);
  // What the page is sent of it: without what was deleted, for a reader who may not see the versions.
  const sent = () => (opts.clears ? LivePast.cleared(state()) : state());
  const refusedId = (update: Uint8Array): number | null => {
    const held = state();
    const ends = changeEnds(held);
    const read = readChanges(ends, update, overlapsHeld(ends, update) ? held : null);
    const taken = [...read.adds].find((client) => foreign.has(client));
    return taken ?? [...read.otherwise.keys()][0] ?? null;
  };
  const sequence = vi.fn(async (op: LiveTabFrame<'test'>) => {
    const update = bytesOfBase64(op.update)!;
    const client = refusedId(update);
    if (client === null) stored.push(update);
    else bus.idTaken('t1', client);
    return client === null;
  });
  const post = vi.fn(async (update: Uint8Array) => {
    if (refusedId(update) !== null) throw new ApiError('update', 409, 'change_id_taken');
    stored.push(update);
  });
  const page: { binding: LiveTabOpenRoomBinding | null; opened: number } = {
    binding: null,
    opened: 0,
  };
  const open = async (): Promise<Y.Doc> => {
    page.opened += 1;
    page.binding = await openLiveTabRoom(KIND, {
      documentId: 'D',
      tabId: 't1',
      canEdit: true,
      sequence,
      post,
      loadState: async () => sent(),
      loadSince: async (vector) => ({
        update: Y.diffUpdate(sent(), vector),
        stateVector: Y.encodeStateVectorFromUpdate(sent()),
      }),
      // As a surface does: the binding is closed, and the tab opened anew.
      reopen: () => {
        page.binding!.close();
        opts.beforeReopening?.();
        void open();
      },
      copies: {
        read: async (key) => copies.get(id(key)) ?? null,
        write: async (copy) => {
          if (opts.keepsCopies === false) throw new Error('no IndexedDB');
          copies.set(id(copy), copy);
        },
        remove: async (key) => void copies.delete(id(key)),
      },
      saveDelayMs: 0,
    });
    return page.binding.doc;
  };
  const inRoom = () => load([state()]).getText('body').toJSON();
  const here = () => page.binding!.doc.getText('body').toJSON();
  /** Somebody else writes under `client`, on what the room holds; relayed only when asked. */
  const forged = (client: number, text: string): Uint8Array => {
    const doc = load([state()]);
    const before = Y.encodeStateVector(doc);
    doc.clientID = client;
    doc.getMap('threads').set('a', text);
    doc.getMap('threads').set('b', text);
    doc.getMap('threads').set('c', text);
    const update = Y.encodeStateAsUpdate(doc, before);
    stored.push(update);
    return update;
  };
  return { stored, foreign, copies, page, open, inRoom, here, forged, sequence, post, state };
}

const type = (doc: Y.Doc, text: string) =>
  doc.getText('body').insert(doc.getText('body').length, text);
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

let h: ReturnType<typeof harness>;
beforeEach(() => bus.connected());
afterEach(() => {
  h.page.binding?.close();
  bus.disconnected();
  markBrowserAccount(null);
});

describe('a change under an id the room holds others under', () => {
  it('comes back whole under a fresh id when the race for its clock is lost', async () => {
    h = harness();
    const doc = await h.open();
    type(doc, 'Offer: ');
    await settle();
    h.forged(doc.clientID, 'no');
    type(doc, 'we pay 12,000 euro');
    await settle();
    expect(h.inRoom()).toBe('Offer: we pay 12,000 euro');
    expect(h.here()).toBe('Offer: we pay 12,000 euro');
    // Typing goes on in the document opened anew, and nothing waits any more.
    type(h.page.binding!.doc, ' in January');
    await settle();
    expect(h.inRoom()).toBe('Offer: we pay 12,000 euro in January');
    expect([h.page.opened, h.copies.size]).toEqual([2, 0]);
  });

  it('comes back whole after an absence, however much was written under the id meanwhile', async () => {
    h = harness();
    const doc = await h.open();
    type(doc, 'Offer: ');
    await settle();
    bus.disconnected();
    type(doc, 'yes');
    h.forged(doc.clientID, 'a long one, whose bytes are one clock each key');
    type(doc, ', all of it');
    bus.connected();
    await settle();
    expect(h.inRoom()).toBe('Offer: yes, all of it');
    expect(h.here()).toBe('Offer: yes, all of it');
  });

  it('comes back in a browser that keeps no copy', async () => {
    h = harness({ keepsCopies: false });
    const doc = await h.open();
    type(doc, 'Offer: ');
    await settle();
    h.forged(doc.clientID, 'no');
    type(doc, 'yes');
    await settle();
    expect(h.inRoom()).toBe('Offer: yes');
  });

  it('comes back from the door, which answers by name', async () => {
    h = harness();
    const doc = await h.open();
    type(doc, 'Offer: ');
    await settle();
    h.forged(doc.clientID, 'no');
    const long = 'word '.repeat(200);
    type(doc, long);
    await settle();
    expect(h.post).toHaveBeenCalled();
    expect(h.inRoom()).toBe(`Offer: ${long}`);
  });

  it('comes back from a copy left behind by a page that is gone', async () => {
    h = harness();
    const doc = await h.open();
    type(doc, 'Offer: ');
    await settle();
    bus.disconnected();
    type(doc, 'kept');
    h.page.binding!.close();
    await settle();
    h.forged(doc.clientID, 'no');
    bus.connected();
    await h.open();
    await settle();
    expect(h.inRoom()).toBe('Offer: kept');
    expect(h.copies.size).toBe(0);
  });
});

describe('a change under an id that is somebody else’s', () => {
  it('is made again when the id is refused before anything is held under it', async () => {
    h = harness();
    const doc = await h.open();
    h.foreign.add(doc.clientID);
    type(doc, 'mine');
    await settle();
    expect(h.inRoom()).toBe('mine');
  });

  it('is left out where somebody else wrote it, and what was written here goes', async () => {
    h = harness();
    const doc = await h.open();
    type(doc, 'Offer: ');
    await settle();
    // Relayed, never stored, and its writer is back to send it.
    const peer = load([h.state()]);
    const before = Y.encodeStateVector(peer);
    peer.getMap('threads').set('theirs', 1);
    h.foreign.add(peer.clientID);
    bus.deliver({ tabId: 't1', update: base64OfBytes(Y.encodeStateAsUpdate(peer, before)) });
    bus.disconnected();
    type(doc, 'yes');
    bus.connected();
    await settle();
    expect(h.inRoom()).toBe('Offer: yes');
    expect(h.page.opened).toBe(2);
  });

  it('is nothing to a binding that never wrote under it', async () => {
    h = harness();
    const doc = await h.open();
    type(doc, 'Offer: ');
    await settle();
    bus.idTaken('t1', 77);
    type(doc, 'yes');
    await settle();
    expect([h.inRoom(), h.page.opened]).toEqual(['Offer: yes', 1]);
    // Never round and round: refused for it again, the tab is opened anew.
    bus.idTaken('t1', 77);
    await settle();
    expect([h.here(), h.page.opened]).toEqual(['Offer: yes', 2]);
  });
});

describe('a copy that holds what somebody else wrote too', () => {
  it('makes again only what was written here', async () => {
    h = harness();
    const doc = await h.open();
    type(doc, 'Offer: ');
    await settle();
    // Relayed, and lost by the room before it was stored: this page has it, and its writer will send it.
    const peer = load([h.state()]);
    const before = Y.encodeStateVector(peer);
    type(peer, 'theirs ');
    const theirs = Y.encodeStateAsUpdate(peer, before);
    bus.deliver({ tabId: 't1', update: base64OfBytes(theirs) });
    bus.disconnected();
    doc.getText('body').insert(0, 'mine ');
    h.page.binding!.close();
    await settle();
    h.forged(doc.clientID, 'no');
    bus.connected();
    await h.open();
    await settle();
    h.stored.push(theirs);
    expect(h.inRoom()).toBe('mine Offer: theirs ');
  });
});

// "What a reader receives of the past": every id stays, the content of what was deleted does not.
describe('a page that is sent nothing deleted', () => {
  const edits = (change: (editor: Y.Doc) => void) => {
    const editor = load([h.state()]);
    const before = Y.encodeStateVector(editor);
    change(editor);
    h.stored.push(Y.encodeStateAsUpdate(editor, before));
  };

  it('never brings back from its copy what somebody deleted meanwhile', async () => {
    h = harness({ clears: true });
    const doc = await h.open();
    // Stored, its confirmation lost with the connection.
    h.sequence.mockImplementationOnce(async (op) => {
      h.stored.push(bytesOfBase64(op.update)!);
      bus.disconnected();
      return false;
    });
    type(doc, 'first ');
    await settle();
    doc.getMap('threads').set('b', 'one more');
    type(doc, 'second');
    h.page.binding!.close();
    await settle();
    edits((editor) => editor.getText('body').delete(0, 'first '.length));
    bus.connected();
    await h.open();
    await settle();
    expect(h.inRoom()).toBe('second');
    expect(load([h.state()]).getMap('threads').get('b')).toBe('one more');
    expect([h.page.opened, h.copies.size]).toEqual([2, 0]);
  });

  it('gets its words back where what took their place was deleted', async () => {
    h = harness({ clears: true });
    const doc = await h.open();
    type(doc, 'Offer: ');
    await settle();
    bus.disconnected();
    h.forged(doc.clientID, 'no');
    edits((editor) => {
      for (const key of ['a', 'b', 'c']) editor.getMap('threads').delete(key);
    });
    type(doc, 'yes');
    bus.connected();
    await settle();
    expect(h.inRoom()).toBe('Offer: yes');
    expect(h.here()).toBe('Offer: yes');
  });
});

describe('what the room holds just so', () => {
  it('is not sent anew under another id after a confirmation that never came', async () => {
    h = harness();
    const doc = await h.open();
    h.sequence.mockImplementationOnce(async (op) => {
      h.stored.push(bytesOfBase64(op.update)!);
      return false;
    });
    type(doc, 'once');
    await settle();
    expect([h.inRoom(), h.page.opened]).toEqual(['once', 1]);
  });
});

// docs/specs/014-identity/what-a-browser-keeps.md "Unsent work": the page itself holds what is made again until the tab
// is open anew, and whoever is at the browser by then may be somebody else.
describe('a change made again as the browser changes hands', () => {
  const madeAgain = async (from: string | null, to: string) => {
    markBrowserAccount(from);
    h = harness({ keepsCopies: false, beforeReopening: () => markBrowserAccount(to) });
    const doc = await h.open();
    type(doc, 'Offer: ');
    await settle();
    h.forged(doc.clientID, 'no');
    type(doc, 'yes');
    await settle();
  };
  const openAgainAs = async (account: string) => {
    h.page.binding!.close();
    markBrowserAccount(account);
    await h.open();
    await settle();
  };

  it('is neither shown to the next account nor sent as theirs, and is back for its maker', async () => {
    await madeAgain('acct_ada', 'acct_bas');
    expect([h.here(), h.inRoom()]).toEqual(['Offer: ', 'Offer: ']);

    await openAgainAs('acct_ada');

    expect([h.here(), h.inRoom()]).toEqual(['Offer: yes', 'Offer: yes']);
  });

  it('goes with a guest who signs in', async () => {
    await madeAgain(null, 'acct_ada');
    expect([h.here(), h.inRoom()]).toEqual(['Offer: yes', 'Offer: yes']);
  });

  it('is gone once its maker’s account is deleted', async () => {
    await madeAgain('acct_ada', 'acct_bas');
    // This browser keeps no databases, which says so after the page's own memory has gone.
    await expect(forgetLiveTabCopies('acct_ada')).rejects.toThrow('IndexedDB unavailable');

    await openAgainAs('acct_ada');

    expect([h.here(), h.inRoom()]).toEqual(['Offer: ', 'Offer: ']);
  });
});
