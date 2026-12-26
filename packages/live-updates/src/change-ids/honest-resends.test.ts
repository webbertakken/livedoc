import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CarriedUpdates, changeEnds, heldJustSo, readChanges } from '../index';

// docs/specs/006-document/kinds-outside-the-canvas.md "Whose id a change is under": what honest pages send again, in
// any stretch, reads as held just so, however the changes were split, joined, deleted, undone or folded on the way.

/** Numbers in [0, 1) from a seed: the same run each time. */
const numbersFrom = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};
const WORDS = ['a', 'offer', '😀', ' ', 'é😁x', 'twelve thousand'];

function pagesTyping(seed: number, steps: number) {
  const next = numbersFrom(seed);
  const pick = (n: number) => Math.floor(next() * n);
  const pages = [101, 102, 103].map((client) => {
    const doc = new Y.Doc({ gc: false });
    doc.clientID = client;
    const undo = new Y.UndoManager([doc.getText('body'), doc.getMap('threads')], {
      captureTimeout: 0,
    });
    return { doc, undo };
  });
  const room: Uint8Array[] = [];
  for (const { doc } of pages)
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin !== 'room') room.push(update);
    });
  const act = ({ doc, undo }: (typeof pages)[number]) => {
    const body = doc.getText('body');
    const at = pick(body.length + 1);
    const many = Math.min(pick(6), body.length - at);
    const acts = [
      () => body.insert(at, WORDS[pick(WORDS.length)]!),
      () => body.insert(at, WORDS[pick(WORDS.length)]!, { bold: pick(2) === 0 }),
      () => body.delete(at, many),
      () => body.format(at, many, { italic: pick(2) === 0 ? true : null }),
      () => doc.getMap('threads').set(`t${pick(4)}`, new Y.Map([['n', pick(9)]])),
      () => doc.getMap('threads').set(`t${pick(4)}`, { list: [pick(9), 'x'], none: undefined }),
      () =>
        doc.getArray('rows').insert(pick(doc.getArray('rows').length + 1), [pick(9), null, 'r']),
      () => undo.undo(),
      () => undo.redo(),
    ];
    acts[pick(acts.length)]!();
  };
  for (let step = 0; step < steps; step += 1) {
    const page = pages[pick(pages.length)]!;
    act(page);
    if (pick(3) === 0) Y.applyUpdate(page.doc, Y.mergeUpdates(room), 'room');
  }
  return { pages, room, pick };
}

describe('what honest pages send again', () => {
  it('reads as held just so, in any stretch, from any page', () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const { pages, room, pick } = pagesTyping(seed, 60);
      const merged = Y.mergeUpdates(room);
      const folded = Y.mergeUpdates([Y.mergeUpdates(room.slice(0, 20)), ...room.slice(20)]);
      const whole = new Y.Doc({ gc: false });
      Y.applyUpdate(whole, merged);
      for (const { doc } of [...pages, { doc: whole }]) {
        const from = new Map(
          [...Y.decodeStateVector(Y.encodeStateVector(doc))].map(([c, end]) => [c, pick(end + 1)]),
        );
        const again = Y.encodeStateAsUpdate(doc, Y.encodeStateVector(from));
        for (const held of [merged, folded, Y.encodeStateAsUpdate(whole)]) {
          const read = readChanges(changeEnds(held), again, held);
          expect([seed, read.otherwise.size, read.adds.size]).toEqual([seed, 0, 0]);
        }
      }
    }
  });

  it('comes back the same when made again under another id', () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const { pages, pick } = pagesTyping(seed, 40);
      const { doc } = pages[0]!;
      const before = Y.encodeStateAsUpdate(doc);
      const begun = new Y.Doc({ gc: false });
      Y.applyUpdate(begun, before);
      const client = begun.clientID;
      const steps: Uint8Array[] = [];
      begun.on('update', (update: Uint8Array) => steps.push(update));
      const body = begun.getText('body');
      for (let i = 0; i < 20; i += 1) {
        body.insert(pick(body.length + 1), WORDS[pick(WORDS.length)]!);
        body.delete(pick(body.length), 1);
        begun.getMap('threads').set(`t${pick(3)}`, new Y.Map([['n', i]]));
      }
      const after = new Y.Doc({ gc: false });
      Y.applyUpdate(after, before);
      const carried = new CarriedUpdates(undefined, heldJustSo(before, steps));
      const again = carried.carry(steps, after, 7).update!;
      expect(changeEnds(again).has(client)).toBe(false);
      Y.applyUpdate(after, again);
      expect(after.getText('body').toDelta()).toEqual(body.toDelta());
      expect(after.getMap('threads').toJSON()).toEqual(begun.getMap('threads').toJSON());
    }
  });
});
