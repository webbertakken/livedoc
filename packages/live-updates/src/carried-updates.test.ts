import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CarriedUpdates } from './carried-updates';
import { lostWriting } from './lost-writing';

// docs/specs/006-document/kinds-outside-the-canvas.md "A change the room refuses": the changes made after a refused one
// are made again on what the room holds, and what stood on the refused one alone is lost with it.

const [ROOM, PAGE, LATER, OTHER, NEW_CLIENT] = [1_000, 2_000, 3_000, 4_000, 7_000];

/** Another page on the same state. Its client is set last: Yjs draws another for a document handed changes under it. */
const pageOn = (state: Uint8Array, client: number) => {
  const page = new Y.Doc();
  Y.applyUpdate(page, state);
  page.clientID = client;
  const steps: Uint8Array[] = [];
  page.on('update', (update: Uint8Array) => steps.push(update));
  return { page, steps };
};

/** A page and its room, both holding `Hello` in one paragraph, and every change the page makes from then on. */
const written = () => {
  const room = new Y.Doc();
  room.clientID = ROOM;
  const first = new Y.XmlElement('p');
  const text = new Y.XmlText();
  text.insert(0, 'Hello');
  first.insert(0, [text]);
  room.getXmlFragment('body').insert(0, [first]);
  return { room, ...pageOn(Y.encodeStateAsUpdate(room), PAGE) };
};
const paragraph = (doc: Y.Doc, at: number) =>
  (doc.getXmlFragment('body').get(at) as Y.XmlElement).get(0) as Y.XmlText;
const reads = (doc: Y.Doc) =>
  doc
    .getXmlFragment('body')
    .toArray()
    .map((p) => ((p as Y.XmlElement).get(0) as Y.XmlText).toJSON());
const addParagraph = (doc: Y.Doc, words: string) => {
  const p = new Y.XmlElement('p');
  const text = new Y.XmlText();
  text.insert(0, words);
  p.insert(0, [text]);
  const body = doc.getXmlFragment('body');
  body.insert(body.length, [p]);
};
/** Drops the first `refused` steps and makes the rest again on the room, as the page does. */
const carryPast = (refused: number, { room, steps }: ReturnType<typeof written>) => {
  const carried = new CarriedUpdates();
  carried.drop(steps.slice(0, refused));
  const made = carried.carry(steps.slice(refused), room, NEW_CLIENT);
  if (made.update) Y.applyUpdate(room, made.update);
  carried.keep(made);
  return { carried, made };
};

describe('changes carried past a refused one', () => {
  it('makes typing elsewhere again, though it stands on a clock the room never gets', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, '!');
    paragraph(w.page, 0).insert(0, 'Oh. ');
    const { carried } = carryPast(1, w);
    expect(reads(w.room)).toEqual(['Oh. Hello']);
    expect(w.room.store.pendingStructs).toBeNull();
    expect(carried.lost.length).toBeGreaterThan(0);
  });

  it('places what was typed right after a refused word where that word stood', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, ' [refused]');
    paragraph(w.page, 0).insert(15, ' there');
    carryPast(1, w);
    expect(reads(w.room)).toEqual(['Hello there']);
  });

  it('loses what was written inside something refused, and says which words those were', () => {
    const w = written();
    addParagraph(w.page, 'A refused paragraph');
    paragraph(w.page, 1).insert(19, ' with more');
    paragraph(w.page, 0).insert(5, '!');
    const { carried } = carryPast(1, w);
    expect(reads(w.room)).toEqual(['Hello!']);
    expect(lostWriting(w.page, carried.lost)).toEqual(['A refused paragraph with more']);
  });

  it('carries a deletion of what the room holds, and forgets one of what it never got', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, ' refused');
    paragraph(w.page, 0).delete(5, 8);
    paragraph(w.page, 0).delete(0, 1);
    carryPast(1, w);
    expect(reads(w.room)).toEqual(['ello']);
  });

  it('writes a map entry over the one the room holds, past a refused one', () => {
    const w = written();
    w.page.getMap('threads').set('a', 'refused');
    w.page.getMap('threads').set('a', 'kept');
    w.page.getMap('threads').set('b', new Y.Map([['text', 'inside']]));
    carryPast(1, w);
    expect(w.room.getMap('threads').toJSON()).toEqual({ a: 'kept', b: { text: 'inside' } });
  });

  it('carries in turns, each standing on what the last one carried', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, '?');
    addParagraph(w.page, 'Second');
    paragraph(w.page, 1).insert(6, ' line');
    paragraph(w.page, 1).insert(0, 'The ');
    const carried = new CarriedUpdates();
    carried.drop(w.steps.slice(0, 1));
    for (const step of w.steps.slice(1)) {
      const made = carried.carry([step], w.room, NEW_CLIENT);
      Y.applyUpdate(w.room, made.update!);
      carried.keep(made);
    }
    expect(reads(w.room)).toEqual(['Hello', 'The Second line']);
  });

  it('forgets a turn that is not kept: its clocks are given out again', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, '?');
    paragraph(w.page, 0).insert(0, 'A ');
    const carried = new CarriedUpdates();
    carried.carry(w.steps, w.room, NEW_CLIENT);
    const made = carried.carry(w.steps.slice(1), w.room, NEW_CLIENT);
    Y.applyUpdate(w.room, made.update!);
    expect(w.room.store.pendingStructs).toBeNull();
    expect(paragraph(w.room, 0).toJSON()).toContain('A ');
  });

  it('sends nothing again that the room holds already', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, '!');
    Y.applyUpdate(w.room, w.steps[0]!);
    const made = new CarriedUpdates().carry(w.steps, w.room, NEW_CLIENT);
    expect(made.update).toBeNull();
    expect(made.lost).toEqual([]);
  });

  it('carries what two sessions of one page wrote, the later standing on the earlier', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, ' and');
    // An update holds the highest client first, so here the later session comes before what it stands on.
    const { page: again, steps: later } = pageOn(Y.encodeStateAsUpdate(w.page), LATER);
    paragraph(again, 0).insert(9, ' goodbye');
    const made = new CarriedUpdates().carry(
      [Y.mergeUpdates([...w.steps, ...later])],
      w.room,
      NEW_CLIENT,
    );
    Y.applyUpdate(w.room, made.update!);
    expect(reads(w.room)).toEqual(['Hello and goodbye']);
  });

  it('carries a whole session as the page reads it, in steps of any size', () => {
    let seed = 7;
    const upTo = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    for (let round = 0; round < 40; round += 1) {
      const w = written();
      for (let edit = 0; edit < 25; edit += 1) {
        const body = w.page.getXmlFragment('body');
        const text = paragraph(w.page, upTo(body.length));
        const at = upTo(text.length + 1);
        const what = upTo(5);
        if (what === 0) addParagraph(w.page, `p${edit}`);
        else if (what === 1 && text.length > at) text.delete(at, 1);
        else if (what === 2 && text.length > at) text.format(at, 1, { bold: edit });
        else text.insert(at, `<${edit}>`);
      }
      const carried = new CarriedUpdates();
      while (w.steps.length > 0) {
        const made = carried.carry(w.steps.splice(0, 1 + upTo(6)), w.room, NEW_CLIENT);
        if (made.update) Y.applyUpdate(w.room, made.update);
        carried.keep(made);
      }
      expect(reads(w.room)).toEqual(reads(w.page));
      expect(carried.lost).toEqual([]);
      expect(w.room.store.pendingStructs).toBeNull();
    }
  });

  it('has no words to give back of a refused paragraph that was gone before it was sent', () => {
    const w = written();
    w.page.transact(() => {
      addParagraph(w.page, 'Gone');
      w.page.getXmlFragment('body').delete(1, 1);
    });
    paragraph(w.page, 0).insert(5, '!');
    const { carried } = carryPast(1, w);
    expect(reads(w.room)).toEqual(['Hello!']);
    expect(lostWriting(w.page, carried.lost)).toEqual([]);
  });

  it('makes a change it is given twice again once', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, '!');
    const made = new CarriedUpdates().carry([...w.steps, ...w.steps], w.room, NEW_CLIENT);
    Y.applyUpdate(w.room, made.update!);
    expect(reads(w.room)).toEqual(['Hello!']);
    expect(made.lost).toEqual([]);
  });

  it('carries an earlier change after a later one was dropped', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, ' there');
    paragraph(w.page, 0).insert(11, ' [refused]');
    const carried = new CarriedUpdates();
    carried.drop(w.steps.slice(1));
    Y.applyUpdate(w.room, carried.carry(w.steps.slice(0, 1), w.room, NEW_CLIENT).update!);
    expect(reads(w.room)).toEqual(['Hello there']);
  });

  it('loses what stands on a change that nobody kept', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, '?');
    paragraph(w.page, 0).insert(6, ' there');
    const made = new CarriedUpdates().carry(w.steps.slice(1), w.room, NEW_CLIENT);
    expect(made.update).toBeNull();
    expect(lostWriting(w.page, made.lost)).toEqual([' there']);
  });

  it('writes nothing into a paragraph that somebody else deleted meanwhile', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, '!');
    w.room.getXmlFragment('body').delete(0, 1);
    const made = new CarriedUpdates().carry(w.steps, w.room, NEW_CLIENT);
    Y.applyUpdate(w.room, made.update!);
    expect(reads(w.room)).toEqual([]);
    expect(w.room.store.pendingStructs).toBeNull();
    expect(made.lost).toEqual([]);
  });

  it('waits before the words of somebody else that the room has yet to be brought', () => {
    const w = written();
    const other = pageOn(Y.encodeStateAsUpdate(w.room), OTHER);
    addParagraph(other.page, 'theirs');
    const mine = pageOn(Y.encodeStateAsUpdate(other.page), PAGE);
    paragraph(mine.page, 1).insert(0, 'Mine, then ');
    const made = new CarriedUpdates().carry(mine.steps, w.room, NEW_CLIENT);
    Y.applyUpdate(w.room, made.update!);
    expect(reads(w.room)).toEqual(['Hello']);
    for (const step of other.steps) Y.applyUpdate(w.room, step);
    expect(reads(w.room)).toEqual(['Hello', 'Mine, then theirs']);
  });

  it('writes the values of a list as they are', () => {
    const w = written();
    w.page.getArray('order').push(['refused']);
    w.page.getArray('order').push(['a', { b: 1 }]);
    const values: unknown[] = [];
    const carried = new CarriedUpdates((value) => {
      values.push(value);
      return value;
    });
    carried.drop(w.steps.slice(0, 1));
    Y.applyUpdate(w.room, carried.carry(w.steps.slice(1), w.room, NEW_CLIENT).update!);
    expect(w.room.getArray('order').toJSON()).toEqual(['a', { b: 1 }]);
    expect(values).toEqual([]);
  });

  it('points at what follows a refused word that opened its line, and at the end of a carried one', () => {
    const w = written();
    paragraph(w.page, 0).insert(0, 'Refused ');
    addParagraph(w.page, 'Second');
    const anchorAt = (at: number, index: number) =>
      Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(paragraph(w.page, at), index));
    w.page.getMap('threads').set('start', anchorAt(0, 0));
    w.page.getMap('threads').set('end', anchorAt(1, 6));
    const carried = new CarriedUpdates((value, _, place) =>
      CarriedUpdates.position(value as Uint8Array, place),
    );
    carried.drop(w.steps.slice(0, 1));
    Y.applyUpdate(w.room, carried.carry(w.steps.slice(1), w.room, NEW_CLIENT).update!);
    const placeOf = (key: string) =>
      Y.createAbsolutePositionFromRelativePosition(
        Y.decodeRelativePosition(w.room.getMap('threads').get(key) as Uint8Array),
        w.room,
      );
    expect(placeOf('start')).toMatchObject({ type: paragraph(w.room, 0), index: 0 });
    expect(placeOf('end')).toMatchObject({ type: paragraph(w.room, 1), index: 6 });
  });

  it('hands each value to its kind, to point at what was carried', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, '?');
    paragraph(w.page, 0).insert(6, ' there');
    const anchor = Y.encodeRelativePosition(
      Y.createRelativePositionFromTypeIndex(paragraph(w.page, 0), 8),
    );
    w.page.getMap('threads').set('start', anchor);
    const carried = new CarriedUpdates((value, key, place) =>
      key === 'start' && value instanceof Uint8Array
        ? CarriedUpdates.position(value, place)
        : value,
    );
    carried.drop(w.steps.slice(0, 1));
    Y.applyUpdate(w.room, carried.carry(w.steps.slice(1), w.room, NEW_CLIENT).update!);
    const at = Y.createAbsolutePositionFromRelativePosition(
      Y.decodeRelativePosition(w.room.getMap('threads').get('start') as Uint8Array),
      w.room,
    );
    expect(at?.index).toBe(7);
    expect(reads(w.room)).toEqual(['Hello there']);
  });
});

describe('the words that were lost', () => {
  it('are none in a page that holds nothing of them', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, ' refused');
    const carried = new CarriedUpdates();
    carried.drop(w.steps);
    expect(lostWriting(w.room, carried.lost)).toEqual([]);
  });

  it('leaves out what was deleted since, and joins what stands together', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, ' one two three');
    paragraph(w.page, 0).delete(9, 4);
    const carried = new CarriedUpdates();
    carried.drop(w.steps);
    expect(lostWriting(w.page, carried.lost)).toEqual([' one three']);
  });

  it('tells two lost stretches of one line from what was kept between them', () => {
    const w = written();
    for (const word of [' one', ' two', ' three'])
      paragraph(w.page, 0).insert(paragraph(w.page, 0).length, word);
    const carried = new CarriedUpdates();
    carried.drop([w.steps[0]!, w.steps[2]!]);
    expect(lostWriting(w.page, carried.lost)).toEqual([' one', ' three']);
  });

  it('reads words in the order they stand, not the order they were typed', () => {
    const w = written();
    paragraph(w.page, 0).insert(5, ' last');
    paragraph(w.page, 0).insert(5, ' first');
    const carried = new CarriedUpdates();
    carried.drop(w.steps);
    expect(lostWriting(w.page, carried.lost)).toEqual([' first last']);
  });
});
