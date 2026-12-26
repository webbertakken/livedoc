import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  CarriedUpdates,
  changeEnds,
  heldJustSo,
  isHeldOtherwise,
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
/** Every change a document makes from here on, one by one. */
const stepsOf = (doc: Y.Doc): Uint8Array[] => {
  const steps: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array, _: unknown, __: Y.Doc, { local }: Y.Transaction) => {
    if (local) steps.push(update);
  });
  return steps;
};
/** The changes made again on what the room holds, under FRESH. */
const madeAgain = (room: Uint8Array, steps: readonly Uint8Array[], refused?: number): Uint8Array =>
  new CarriedUpdates(
    undefined,
    heldJustSo(room, steps, (client) => client === refused),
  ).carry(steps, load([room], OTHER), FRESH).update ?? Uint8Array.of(0, 0);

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

describe('what is held of changes sent again', () => {
  it('ends where the state says something else, in the middle of a word too', () => {
    const held = shared();
    const typed = (word: string) => {
      const doc = load([held], EDITOR);
      return changeOf(doc, () => doc.getText('body').insert(7, word));
    };
    const room = Y.mergeUpdates([held, typed('yeah')]);
    expect(heldJustSo(room, [typed('yes')]).get(EDITOR)).toBe(9);
    expect(isHeldOtherwise(room, [typed('yes')])).toBe(true);
  });

  it('is nothing else for a change past all the state holds', () => {
    const held = shared();
    const doc = load([held], EDITOR);
    const typed = changeOf(doc, () => doc.getText('body').insert(7, 'yes'));
    expect(isHeldOtherwise(held, [typed])).toBe(false);
  });
});

describe('changes made again under a fresh id', () => {
  it('keep every word of an Editor whose clocks were taken, shorter or longer than theirs', () => {
    for (const taken of ['no', 'something much longer than what the Editor wrote']) {
      const held = shared();
      const forger = load([held], EDITOR);
      forger.getMap('threads').set('a', taken);
      for (const [i, unit] of [...taken].entries()) forger.getMap('threads').set(`k${i}`, unit);
      const room = stateOf(forger);

      const editor = load([held], EDITOR);
      const steps = stepsOf(editor);
      editor.getText('body').insert(7, 'we pay 😀 on 5 January');
      editor.getText('body').delete(8, 1);
      expect(isHeldOtherwise(room, steps)).toBe(true);
      const again = madeAgain(room, steps);

      expect([...read(room, again).adds]).toEqual([FRESH]);
      const after = load([room, again], OTHER);
      expect(after.getText('body').toJSON()).toBe('Offer: w pay 😀 on 5 January');
      expect(after.getMap('threads').get('a')).toBe(taken);
    }
  });

  it('leave what the room holds just so, and start at the first change it does not', () => {
    const editor = load([shared()], EDITOR);
    const steps = stepsOf(editor);
    editor.getText('body').insert(7, 'ab');
    const room = stateOf(editor);
    editor.getText('body').insert(9, 'cd');
    const again = madeAgain(room, steps);
    expect(isHeldOtherwise(room, steps)).toBe(false);
    expect(changeEnds(again)).toEqual(new Map([[FRESH, 2]]));
    expect(load([room, again], OTHER).getText('body').toJSON()).toBe('Offer: abcd');
  });

  it('are only what was written here of a run the room wrote on under the same id', () => {
    const held = shared();
    const editor = load([held], EDITOR);
    const steps = stepsOf(editor);
    editor.getText('body').insert(7, 'ab');
    const forger = load([held], EDITOR);
    forger.getText('body').insert(7, 'xbcd');
    const room = stateOf(forger);
    // Relayed: what the page holds under its own id is the room's from here on, what it wrote is in its steps.
    Y.applyUpdate(editor, room);
    const again = madeAgain(room, steps);
    expect(changeEnds(again)).toEqual(new Map([[FRESH, 2]]));
    const text = load([room, again], OTHER).getText('body').toJSON();
    expect([text.includes('xbcd'), text.includes('ab')]).toEqual([true, true]);
  });

  it('take what is gone from the state for their own, but not under an id the room refused', () => {
    const editor = load([shared()], EDITOR);
    const steps = stepsOf(editor);
    editor.getText('body').insert(7, 'yes');
    const other = load([stateOf(editor)], OTHER);
    other.getText('body').delete(7, 3);
    const cleared = LivePast.cleared(stateOf(other));
    const reads = (refused?: number) =>
      load([cleared, madeAgain(cleared, steps, refused)], OTHER)
        .getText('body')
        .toJSON();
    expect(isHeldOtherwise(cleared, steps)).toBe(false);
    expect([reads(), reads(OTHER), reads(EDITOR)]).toEqual(['Offer: ', 'Offer: ', 'Offer: yes']);
  });

  it('never cut a character in two', () => {
    const held = shared();
    const forger = load([held], EDITOR);
    forger.getText('body').insert(7, '😀');
    const editor = load([held], EDITOR);
    const steps = stepsOf(editor);
    editor.getText('body').insert(7, '😁!');
    const room = stateOf(forger);
    const after = load([room, madeAgain(room, steps)], OTHER);
    expect(after.getText('body').toJSON()).toContain('😁!');
  });

  it('are past nothing that stands behind a gap in what the room holds', () => {
    const editor = load([shared()], EDITOR);
    const held = stateOf(editor);
    const steps = stepsOf(editor);
    editor.getMap('m').set('a', 1);
    editor.getText('body').insert(7, 'yes');
    // The first was refused, and the second stored behind it, where nobody can read it.
    const room = Y.mergeUpdates([held, steps[1]!]);
    expect(heldJustSo(room, steps)).toEqual(new Map([[EDITOR, 7]]));
    const after = load([room, madeAgain(room, steps)], OTHER);
    expect(after.getText('body').toJSON()).toBe('Offer: yes');
  });

  it('leave what somebody else wrote to them, and wait for what they stand in', () => {
    const held = shared();
    const other = load([held], OTHER);
    const theirs = changeOf(other, () => {
      other.getText('body').insert(7, 'theirs ');
      other.getMap('threads').set('note', new Y.Text('their '));
    });
    const editor = load([held, theirs], EDITOR);
    const steps = stepsOf(editor);
    editor.getText('body').delete(7, 3);
    editor.getText('body').insert(0, 'mine ');
    (editor.getMap('threads').get('note') as Y.Text).insert(6, 'note');
    const again = madeAgain(held, steps);
    expect([...changeEnds(again).keys()]).toEqual([FRESH]);
    expect(load([held, again], OTHER).getText('body').toJSON()).toBe('mine Offer: ');
    const whole = load([held, again, theirs], 7);
    expect(whole.getText('body').toJSON()).toBe('mine Offer: theirs ');
    expect(String(whole.getMap('threads').get('note'))).toBe('their note');
  });

  it('are nothing at all where the room holds everything', () => {
    const editor = load([shared()], EDITOR);
    const steps = stepsOf(editor);
    editor.getText('body').insert(7, 'a');
    expect(madeAgain(stateOf(editor), steps)).toEqual(Uint8Array.of(0, 0));
  });

  it('are the same from two pages that find the same ones, whatever either has heard of the other', () => {
    const held = shared();
    const editor = load([held], EDITOR);
    const steps = stepsOf(editor);
    for (const word of ['a', 'b', 'c']) editor.getText('body').insert(7, word);
    const room = load([held], OTHER);
    const pages = [0, 1].map(() => new CarriedUpdates());
    for (const step of steps)
      for (const page of pages) {
        const made = page.carry([step], room, FRESH);
        Y.applyUpdate(room, made.update!);
        page.keep(made);
      }
    expect(room.getText('body').toJSON()).toBe('Offer: cba');
  });
});
