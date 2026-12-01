// docs/specs/035-pdf-documents/live-editing-and-storage.md "A change carried across a replacement": a thread's
// unconfirmed changes carried comment by comment onto the new state, which kept the threads whole; lost where the
// thread or the comment is gone from it.
import { describe, expect, it } from 'vitest';
import type * as Y from 'yjs';
import type { OfficeComment } from '@livedoc/document';
import { PdfLiveChanges } from './live-changes';
import { PdfThreads } from './threads';
import { PdfUnconfirmed } from './unconfirmed';

const NO_ANCHORS = { pages: new Set<string>(), fileMarks: new Set<string>() };
const comment = (id: string, at: number, text = `words ${id}`): OfficeComment => ({
  id,
  text,
  at,
  author: { key: 'k-ada', name: 'Ada', colour: '#112233' },
});

/** What the room holds (a thread on m1 with one comment), this browser's copy of it, and the replaced state. */
function three(): { room: Y.Doc; live: Y.Doc; next: Y.Doc } {
  const room = PdfLiveChanges.load();
  PdfThreads.begin(room, 'm1', comment('a', 1), null);
  const live = PdfLiveChanges.load([PdfLiveChanges.encode(room)]);
  const next = PdfLiveChanges.load();
  PdfThreads.copy(room, next, null);
  return { room, live, next };
}

describe('carrying a thread’s unconfirmed changes', () => {
  it('reads a reply, an edit, a reaction and resolving made here, by the thread', () => {
    const { room, live } = three();
    PdfThreads.reply(live, 'm1', comment('b', 2), null);
    const changes = PdfUnconfirmed.read(room, live);
    expect(changes).toEqual([
      expect.objectContaining({ root: 'threads', id: 'm1', held: expect.anything() }),
    ]);
    expect(PdfUnconfirmed.parse(JSON.parse(JSON.stringify(changes)))).toEqual(changes);
  });

  it('carries a reply, an edit, a reaction and a state given onto the state that kept the thread', () => {
    const { room, live, next } = three();
    PdfThreads.reply(live, 'm1', comment('b', 2), null);
    PdfThreads.edit(live, 'm1', 'a', { text: 'Changed', at: 5 }, null);
    PdfThreads.react(live, 'm1', 'a', { emoji: '👍', key: 'k-ada', on: true }, null);
    const by = { name: 'Ada', key: 'k-ada' };
    PdfThreads.give(live, 'm1', { id: 's1', state: 'Rejected', at: 6, by }, null);
    PdfThreads.give(live, 'm1', { id: 's2', state: 'Completed', at: 7, by }, null);
    // Someone else's reply, confirmed before the replacement, stays.
    PdfThreads.reply(next, 'm1', comment('z', 3), null);
    const carried = PdfUnconfirmed.carry(next, PdfUnconfirmed.read(room, live), NO_ANCHORS);
    expect(carried).toEqual({ carried: 1, already: 0, lost: [] });
    const [thread] = PdfThreads.read(next);
    expect(thread!.resolved).toBe(true);
    expect(thread!.comments.map((c) => c.id)).toEqual(['a', 'b', 'z']);
    expect(thread!.comments[0]).toMatchObject({ text: 'Changed', reactions: { '👍': ['k-ada'] } });
    expect(thread!.states.map((given) => given.id)).toEqual(['s1', 's2']);
  });

  it('carries resolving from a copy kept before threads held states', () => {
    const { room, live, next } = three();
    PdfThreads.resolve(live, 'm1', true, null);
    const carried = PdfUnconfirmed.carry(next, PdfUnconfirmed.read(room, live), NO_ANCHORS);
    expect(carried).toEqual({ carried: 1, already: 0, lost: [] });
    expect(PdfThreads.read(next)[0]).toMatchObject({ resolved: true, states: [] });
  });

  it('begins a thread made here, and removes a comment removed here', () => {
    const { room, live, next } = three();
    PdfThreads.begin(live, 'm2', comment('n', 4), null);
    PdfThreads.reply(room, 'm1', comment('b', 2), null);
    PdfThreads.reply(next, 'm1', comment('b', 2), null);
    PdfThreads.reply(live, 'm1', comment('b', 2), null);
    PdfThreads.remove(live, 'm1', 'b', null);
    const carried = PdfUnconfirmed.carry(next, PdfUnconfirmed.read(room, live), NO_ANCHORS);
    expect(carried.carried).toBe(2);
    expect(PdfThreads.read(next).map((t) => [t.mark, t.comments.map((c) => c.id)])).toEqual([
      ['m1', ['a']],
      ['m2', ['n']],
    ]);
  });

  it('is lost where its thread is gone from the new state, and already there where it holds it', () => {
    const { room, live } = three();
    PdfThreads.reply(live, 'm1', comment('b', 2), null);
    const empty = PdfLiveChanges.load();
    const lost = PdfUnconfirmed.carry(empty, PdfUnconfirmed.read(room, live), NO_ANCHORS);
    expect(lost.lost.map((c) => c.id)).toEqual(['m1']);
    const holding = PdfLiveChanges.load([PdfLiveChanges.encode(live)]);
    expect(PdfUnconfirmed.carry(holding, PdfUnconfirmed.read(room, live), NO_ANCHORS)).toEqual({
      carried: 0,
      already: 1,
      lost: [],
    });
  });
});
