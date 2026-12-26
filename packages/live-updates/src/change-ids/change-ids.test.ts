import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  changeEnds,
  changesMadeAgain,
  LivePast,
  overlapsHeld,
  readChanges,
  withoutDeletedContent,
} from '../index';

// docs/specs/006-document/kinds-outside-the-canvas.md "Whose id a change is under".

const EDITOR = 1111;
const OTHER = 2222;
const FRESH = 9999;

const load = (updates: readonly Uint8Array[], client: number): Y.Doc => {
  const doc = new Y.Doc({ gc: false });
  for (const update of updates) Y.applyUpdate(doc, update);
  // Last: Yjs draws another id for a document that is handed changes under its own.
  doc.clientID = client;
  return doc;
};
const stateOf = (doc: Y.Doc) => Y.encodeStateAsUpdate(doc);
const changeOf = (doc: Y.Doc, change: () => void): Uint8Array => {
  const before = Y.encodeStateVector(doc);
  change();
  return Y.encodeStateAsUpdate(doc, before);
};
const read = (held: Uint8Array, update: Uint8Array) =>
  readChanges(changeEnds(held), update, overlapsHeld(changeEnds(held), update) ? held : null);
const own = (doc: Y.Doc) => new Map([[EDITOR, Y.getState(doc.store, EDITOR)]]);

/** The state both share: "Offer: ", written under EDITOR. */
const shared = (): Uint8Array => {
  const doc = load([], EDITOR);
  doc.getText('body').insert(0, 'Offer: ');
  return stateOf(doc);
};

describe('readChanges', () => {
  it('tells a new change from one held just so', () => {
    const held = shared();
    const doc = load([held], EDITOR);
    const typed = changeOf(doc, () => doc.getText('body').insert(7, 'yes'));
    expect([...read(held, typed).adds]).toEqual([EDITOR]);
    const after = read(stateOf(doc), typed);
    expect([after.adds.size, after.otherwise.size]).toEqual([0, 0]);
  });

  it('finds the first clock that says something else, whatever its kind', () => {
    const held = shared();
    const kinds: Record<string, (doc: Y.Doc) => void> = {
      text: (doc) => doc.getText('body').insert(7, 'yea'),
      elsewhere: (doc) => doc.getText('body').insert(0, 'yes'),
      format: (doc) => doc.getText('body').format(0, 2, { bold: true }),
      value: (doc) => doc.getMap('threads').set('a', 1),
      'other value': (doc) => doc.getMap('threads').set('a', { b: [2] }),
      'other key': (doc) => doc.getMap('threads').set('b', 1),
      bytes: (doc) => doc.getMap('threads').set('a', Uint8Array.of(1)),
      map: (doc) => doc.getMap('threads').set('a', new Y.Map()),
      array: (doc) => doc.getMap('threads').set('a', new Y.Array()),
      element: (doc) => doc.getXmlFragment('x').insert(0, [new Y.XmlElement('p')]),
      'other element': (doc) => doc.getXmlFragment('x').insert(0, [new Y.XmlElement('q')]),
    };
    const made = Object.entries(kinds).map(([name, change]) => {
      const doc = load([held], EDITOR);
      return { name, update: changeOf(doc, () => change(doc)), state: stateOf(doc) };
    });
    for (const a of made)
      for (const b of made) {
        const { otherwise } = read(a.state, b.update);
        expect([a.name, b.name, otherwise.has(EDITOR)]).toEqual([a.name, b.name, a !== b]);
      }
  });

  it('names a deletion of what is not written yet, and none of what is', () => {
    const held = shared();
    const doc = load([held], EDITOR);
    const typed = changeOf(doc, () => doc.getText('body').insert(7, 'yes'));
    const deleted = changeOf(doc, () => doc.getText('body').delete(7, 3));
    expect([...read(held, deleted).adds]).toEqual([EDITOR]);
    expect(read(Y.mergeUpdates([held, typed]), deleted).adds.size).toBe(0);
    expect([...read(held, Y.mergeUpdates([typed, deleted])).adds]).toEqual([EDITOR]);
  });

  it('counts a change that fills a gap as new', () => {
    const held = shared();
    const doc = load([held], EDITOR);
    const first = changeOf(doc, () => doc.getText('body').insert(7, 'a'));
    const second = changeOf(doc, () => doc.getMap('m').set('a', 1));
    const gapped = Y.mergeUpdates([held, second]);
    expect([...read(gapped, first).adds]).toEqual([EDITOR]);
    expect(read(gapped, second).adds.size).toBe(0);
  });

  it('reads a gap in what is sent as nothing said, and another client beside it by itself', () => {
    const held = shared();
    const doc = load([held], EDITOR);
    const first = changeOf(doc, () => doc.getText('body').insert(7, 'a'));
    changeOf(doc, () => doc.getMap('m').set('a', 1));
    const third = changeOf(doc, () => doc.getMap('m').set('b', 1));
    const other = load([held], OTHER);
    const theirs = changeOf(other, () => other.getMap('m').set('c', 1));
    const after = read(Y.mergeUpdates([held, first]), Y.mergeUpdates([first, third, theirs]));
    expect([[...after.adds].sort(), after.otherwise.size]).toEqual([[EDITOR, OTHER], 0]);
  });

  it('reads content dropped by whoever held it as something else, and dropped by its sender as nothing lost', () => {
    const held = shared();
    const typing = (gc: boolean) => {
      const doc = new Y.Doc({ gc });
      Y.applyUpdate(doc, held);
      doc.clientID = EDITOR;
      const list = changeOf(doc, () => {
        const paragraph = new Y.XmlElement('p');
        doc.getXmlFragment('x').insert(0, [paragraph]);
        paragraph.insert(0, [new Y.XmlText('yes')]);
        doc.getXmlFragment('x').delete(0, 1);
      });
      return Y.mergeUpdates([held, list]);
    };
    expect(read(typing(true), typing(false)).otherwise.has(EDITOR)).toBe(true);
    expect(read(typing(false), typing(true)).otherwise.size).toBe(0);
  });

  it('reads dropped content by its place where the holder thins', () => {
    const held = shared();
    const at = (index: number, text: string) => {
      const doc = load([held], EDITOR);
      return changeOf(doc, () => doc.getText('body').insert(index, text));
    };
    const thinned = Y.mergeUpdates([held, at(7, 'yes')]);
    const doc = load([thinned], OTHER);
    doc.getText('body').delete(7, 3);
    const dropped = withoutDeletedContent(stateOf(doc));
    const reads = (update: Uint8Array) =>
      readChanges(changeEnds(dropped), update, dropped, 'same-in-place').otherwise.has(EDITOR);
    expect([reads(at(7, 'yes')), reads(at(7, 'yea')), reads(at(0, 'yes'))]).toEqual([
      false,
      false,
      true,
    ]);
  });
});

describe('changesMadeAgain', () => {
  it('keeps every word of an Editor whose clocks were taken, shorter or longer than theirs', () => {
    for (const taken of ['no', 'something much longer than what the Editor wrote']) {
      const held = shared();
      const forger = load([held], EDITOR);
      forger.getMap('threads').set('a', taken);
      for (const [i, unit] of [...taken].entries()) forger.getMap('threads').set(`k${i}`, unit);
      const room = stateOf(forger);

      const editor = load([held], EDITOR);
      editor.getText('body').insert(7, 'we pay 😀 on 5 January');
      editor.getText('body').delete(8, 1);
      const mineEnds = own(editor);
      // What the room relayed meanwhile is in the page too.
      Y.applyUpdate(editor, room);
      const again = changesMadeAgain(room, stateOf(editor), mineEnds, { fresh: () => FRESH });

      expect([...read(room, again).adds]).toEqual([FRESH]);
      const after = load([room, again], OTHER);
      expect(after.getText('body').toJSON()).toBe('Offer: w pay 😀 on 5 January');
      expect(after.getMap('threads').get('a')).toBe(taken);
    }
  });

  it('leaves what the room holds just so, and starts at the first change it does not', () => {
    const held = shared();
    const editor = load([held], EDITOR);
    editor.getText('body').insert(7, 'ab');
    const room = stateOf(editor);
    editor.getText('body').insert(9, 'cd');
    const again = changesMadeAgain(room, stateOf(editor), own(editor), { fresh: () => FRESH });
    expect(changeEnds(again)).toEqual(new Map([[FRESH, 2]]));
    expect(load([room, again], OTHER).getText('body').toJSON()).toBe('Offer: abcd');
  });

  it('makes again only what was written here of a run the room wrote on under the same id', () => {
    const held = shared();
    const editor = load([held], EDITOR);
    editor.getText('body').insert(7, 'ab');
    const ends = own(editor);
    // The room's run has the same second half, and goes on: Yjs joins it to what was written here.
    const forger = load([held], EDITOR);
    forger.getText('body').insert(7, 'xbcd');
    const room = stateOf(forger);
    Y.applyUpdate(editor, room);
    const again = changesMadeAgain(room, stateOf(editor), ends, { fresh: () => FRESH });
    expect(changeEnds(again)).toEqual(new Map([[FRESH, 2]]));
    const text = load([room, again], OTHER).getText('body').toJSON();
    expect([text.includes('xbcd'), text.includes('ab')]).toEqual([true, true]);
  });

  it('makes again what a page dropped, and across a gap in its copy', () => {
    const held = shared();
    const editor = new Y.Doc({ gc: true });
    Y.applyUpdate(editor, held);
    editor.clientID = EDITOR;
    const dropped = changeOf(editor, () => {
      const paragraph = new Y.XmlElement('p');
      editor.getXmlFragment('x').insert(0, [paragraph]);
      paragraph.insert(0, [new Y.XmlText('gone')]);
      editor.getXmlFragment('x').delete(0, 1);
    });
    changeOf(editor, () => editor.getMap('m').set('missing', 1));
    const kept = changeOf(editor, () => editor.getText('body').insert(7, 'kept'));
    const again = changesMadeAgain(held, Y.mergeUpdates([dropped, kept]), own(editor), {
      fresh: () => FRESH,
    });
    expect([...changeEnds(again).keys()]).toEqual([FRESH]);
    // What stands behind the gap waits for what is missing, as it did in the copy.
    expect(load([held, again], OTHER).getText('body').toJSON()).toBe('Offer: ');
  });

  it('takes what is gone from the state for its own, but not under an id the room refused', () => {
    const held = shared();
    const editor = load([held], EDITOR);
    editor.getText('body').insert(7, 'yes');
    const mine = stateOf(editor);
    const other = load([mine], OTHER);
    other.getText('body').delete(7, 3);
    const cleared = LivePast.cleared(stateOf(other));
    const again = (refused?: ReadonlySet<number>) =>
      load(
        [
          cleared,
          changesMadeAgain(cleared, mine, own(editor), { ...(refused ? { refused } : {}) }),
        ],
        OTHER,
      )
        .getText('body')
        .toJSON();
    expect(readChanges(changeEnds(cleared), mine, cleared, 'same').otherwise.size).toBe(0);
    expect([again(), again(new Set([EDITOR]))]).toEqual(['Offer: ', 'Offer: yes']);
  });

  it('never cuts a character in two', () => {
    const held = shared();
    const forger = load([held], EDITOR);
    forger.getText('body').insert(7, '😀');
    const editor = load([held], EDITOR);
    editor.getText('body').insert(7, '😁!');
    const room = stateOf(forger);
    const again = changesMadeAgain(room, stateOf(editor), own(editor), { fresh: () => FRESH });
    expect(load([room, again], OTHER).getText('body').toJSON()).toContain('😁!');
  });

  it('keeps structure and the anchors that stand on it', () => {
    const held = shared();
    const forger = load([held], EDITOR);
    forger.getText('body').insert(0, 'xxxxxxxxxxxxxxxxxxxxxxxx');
    const room = stateOf(forger);

    const editor = load([held], EDITOR);
    const paragraph = new Y.XmlElement('p');
    editor.getXmlFragment('x').insert(0, [paragraph]);
    const text = new Y.XmlText('quoted');
    paragraph.insert(0, [text]);
    const anchor = Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text, 2));
    editor.getMap('threads').set('a', anchor);
    const empty = new Y.XmlElement('empty');
    editor.getXmlFragment('x').insert(1, [empty]);
    const inEmpty = Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(empty, 0));
    // Bytes that are no position: too short for one, longer than any, and one with something behind it.
    const plain = [Uint8Array.of(1, 2, 3), new Uint8Array(40), Uint8Array.of(...anchor, 9)];
    editor.getMap('threads').set('b', { nested: [anchor, inEmpty], plain });
    const again = changesMadeAgain(room, stateOf(editor), own(editor), { fresh: () => FRESH });

    const after = load([room, again], OTHER);
    const run = (after.getXmlFragment('x').get(0) as Y.XmlElement).get(0) as Y.XmlText;
    expect(run.toString()).toBe('quoted');
    const b = after.getMap('threads').get('b') as {
      nested: Uint8Array[];
      plain: Uint8Array[];
    };
    for (const bytes of [after.getMap('threads').get('a') as Uint8Array, b.nested[0]!]) {
      const at = Y.createAbsolutePositionFromRelativePosition(
        Y.decodeRelativePosition(bytes),
        after,
      );
      expect([at?.type === run, at?.index]).toEqual([true, 2]);
    }
    const place = Y.decodeRelativePosition(b.nested[1]!);
    expect(place.type?.client).toBe(FRESH);
    expect(b.plain).toEqual(plain);
  });

  it('leaves what somebody else wrote to them, and never deletes what is not written', () => {
    const held = shared();
    const other = load([held], OTHER);
    const theirs = changeOf(other, () => other.getText('body').insert(7, 'theirs '));
    const editor = load([held, theirs], EDITOR);
    editor.getText('body').delete(7, 3);
    editor.getText('body').insert(0, 'mine ');
    const again = changesMadeAgain(held, stateOf(editor), own(editor), { fresh: () => FRESH });
    expect([...read(held, again).adds]).toEqual([FRESH]);
    expect(load([held, again], OTHER).getText('body').toJSON()).toBe('mine Offer: ');
  });

  it('is nothing at all where the room holds everything', () => {
    const held = shared();
    const editor = load([held], EDITOR);
    expect(changesMadeAgain(held, stateOf(editor), own(editor))).toEqual(Uint8Array.of(0, 0));
  });

  it('draws another id when the one drawn is used', () => {
    const held = shared();
    const editor = load([held], EDITOR);
    editor.getText('body').insert(7, 'a');
    const drawn = [EDITOR, FRESH];
    const again = changesMadeAgain(held, stateOf(editor), own(editor), {
      fresh: () => drawn.shift()!,
    });
    expect([...changeEnds(again).keys()]).toEqual([FRESH]);
  });
});
