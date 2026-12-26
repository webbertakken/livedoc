// docs/specs/034-text-documents/live-editing-and-storage.md "What the room loads".
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { deletionsOfUpdate, withoutDeletedContent } from './without-deleted-content';

const BODY = 'body';

const paragraph = (words: string): Y.XmlElement => {
  const element = new Y.XmlElement('paragraph');
  element.insert(0, [new Y.XmlText(words)]);
  return element;
};

const load = (update: Uint8Array): Y.Doc => {
  const doc = new Y.Doc({ gc: false });
  Y.applyUpdate(doc, update);
  return doc;
};

/** A fragment or text as XML. */
const xml = (node: unknown): string => (node as { toString(): string }).toString();

const read = (update: Uint8Array) => xml(load(update).getXmlFragment(BODY).toJSON());

const holds = (update: Uint8Array, words: string): boolean =>
  new TextDecoder().decode(update).includes(words);

/** A document, and every update it made, merged as a room's compaction merges its log. */
const writing = () => {
  const doc = new Y.Doc({ gc: false });
  const log: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => log.push(update));
  return { doc, body: doc.getXmlFragment(BODY), state: () => Y.mergeUpdates(log) };
};

/** A document whose every paragraph was replaced once. */
const rewritten = () => {
  const w = writing();
  w.body.insert(0, [paragraph('the old opening'), paragraph('the old ending')]);
  w.body.delete(0, 2);
  w.body.insert(0, [paragraph('the new opening')]);
  return w;
};

describe('withoutDeletedContent', () => {
  it('reads as the state did', () => {
    const state = rewritten().state();

    expect(read(withoutDeletedContent(state))).toBe(read(state));
  });

  it('holds none of the deleted words', () => {
    const stripped = withoutDeletedContent(rewritten().state());

    expect(holds(stripped, 'the old')).toBe(false);
  });

  it('keeps the state vector and the delete set', () => {
    const state = rewritten().state();

    const stripped = load(withoutDeletedContent(state));

    expect(Y.encodeStateVector(stripped)).toEqual(Y.encodeStateVector(load(state)));
    expect(Y.equalSnapshots(Y.snapshot(stripped), Y.snapshot(load(state)))).toBe(true);
  });

  it('does not grow with each rewrite of the same text', () => {
    const w = writing();
    w.body.insert(0, [paragraph('a line of writing that stays the same length')]);
    const once = withoutDeletedContent(w.state()).byteLength;

    for (let i = 0; i < 50; i += 1) {
      w.body.delete(0, 1);
      w.body.insert(0, [paragraph('a line of writing that stays the same length')]);
    }

    expect(withoutDeletedContent(w.state()).byteLength).toBeLessThan(once + 50 * 20);
    expect(w.state().byteLength).toBeGreaterThan(50 * 40);
  });

  it('takes an edit made on it onto the whole state', () => {
    const w = rewritten();
    const stripped = load(withoutDeletedContent(w.state()));
    const before = Y.encodeStateVector(stripped);
    const text = (stripped.getXmlFragment(BODY).get(0) as Y.XmlElement).get(0) as Y.XmlText;
    text.insert(0, 'and ');
    stripped.getXmlFragment(BODY).push([paragraph('a last line')]);

    Y.applyUpdate(w.doc, Y.encodeStateAsUpdate(stripped, before));

    expect(w.body.toJSON()).toBe(stripped.getXmlFragment(BODY).toJSON());
  });

  it('keeps the standing part of an item only part of which was deleted', () => {
    const w = writing();
    w.body.insert(0, [paragraph('kept and dropped')]);
    ((w.body.get(0) as Y.XmlElement).get(0) as Y.XmlText).delete(4, 12);
    const state = w.state();

    expect(read(withoutDeletedContent(state))).toBe('<paragraph>kept</paragraph>');
  });

  it('reads a paragraph another writer wrote into after it was deleted as gone', () => {
    const w = writing();
    w.body.insert(0, [paragraph('doomed')]);
    const other = load(w.state());
    const before = Y.encodeStateVector(other);
    ((other.getXmlFragment(BODY).get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(6, ' late');
    w.body.delete(0, 1);
    const state = Y.mergeUpdates([w.state(), Y.encodeStateAsUpdate(other, before)]);

    expect(read(withoutDeletedContent(state))).toBe('');
  });

  it('collects what stands on a collected item alone, as a later insert carries no parent', () => {
    const w = writing();
    w.body.insert(0, [paragraph('first words')]);
    const text = (w.body.get(0) as Y.XmlElement).get(0) as Y.XmlText;
    text.insert(text.length, ' and later ones');
    text.insert(0, 'before them ');
    w.body.delete(0, 1);
    w.body.insert(0, [paragraph('standing')]);

    const stripped = withoutDeletedContent(w.state());

    expect(holds(stripped, 'later ones')).toBe(false);
    expect(read(stripped)).toBe('<paragraph>standing</paragraph>');
  });

  it('keeps formatting and map entries as they stand', () => {
    const w = writing();
    w.body.insert(0, [paragraph('some bold words')]);
    const text = (w.body.get(0) as Y.XmlElement).get(0) as Y.XmlText;
    text.format(5, 4, { bold: true });
    text.format(5, 4, { bold: null });
    text.format(0, 4, { italic: true });
    w.doc.getMap('meta').set('title', 'old');
    w.doc.getMap('meta').set('title', 'new');
    const state = w.state();

    const stripped = load(withoutDeletedContent(state));

    const kept = (stripped.getXmlFragment(BODY).get(0) as Y.XmlElement).get(0) as Y.XmlText;
    expect(kept.toDelta()).toEqual(text.toDelta());
    expect(stripped.getMap('meta').toJSON()).toEqual({ title: 'new' });
  });

  it('passes over ranges an earlier collection left', () => {
    const doc = new Y.Doc();
    const body = doc.getXmlFragment(BODY);
    body.insert(0, [paragraph('collected'), paragraph('standing')]);
    body.delete(0, 1);
    const state = Y.encodeStateAsUpdate(doc);

    expect(read(withoutDeletedContent(state))).toBe('<paragraph>standing</paragraph>');
  });

  it('keeps the content of deletions it was not asked to drop', () => {
    const w = writing();
    w.body.insert(0, [paragraph('dropped long ago')]);
    w.body.delete(0, 1);
    const earlier = deletionsOfUpdate(w.state());
    w.body.insert(0, [paragraph('deleted just now')]);
    w.body.delete(0, 1);

    const stripped = withoutDeletedContent(w.state(), earlier);

    expect(holds(stripped, 'long ago')).toBe(false);
    expect(holds(stripped, 'just now')).toBe(true);
  });
});

describe('deletionsOfUpdate', () => {
  it('answers what decoding the whole update answers', () => {
    const state = rewritten().state();

    expect(deletionsOfUpdate(state)).toEqual(Y.decodeUpdate(state).ds);
  });
});
