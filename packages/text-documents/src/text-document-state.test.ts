import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import { Body } from './body';
import { ListDefinition } from './model/lists';
import { Watermarks } from './model/watermark';
import { TEXT_DOCUMENT_SEED_CLIENT, TextDocumentState } from './text-document-state';

const typeInto = (doc: Y.Doc, index: number, at: number, text: string) => {
  const paragraph = TextDocumentState.body(doc).get(index) as Y.XmlElement;
  let node = paragraph.get(0) as Y.XmlText | undefined;
  if (!node) {
    node = new Y.XmlText();
    paragraph.insert(0, [node]);
  }
  node.insert(at, text);
};

// docs/specs/034-text-documents/live-editing-and-storage.md "Storage": every state is the seed merged with what is
// stored, so no surface invents a first paragraph.
describe('TextDocumentState', () => {
  it('starts from one empty paragraph, written by the seed client', () => {
    const doc = TextDocumentState.load();
    expect(TextDocumentState.paragraphs(doc)).toEqual([{ text: '' }]);
    expect([...doc.store.clients.keys()]).toEqual([TEXT_DOCUMENT_SEED_CLIENT]);
  });

  it('pins the seed to the bytes Yjs writes for it', () => {
    const doc = new Y.Doc({ gc: false });
    doc.clientID = TEXT_DOCUMENT_SEED_CLIENT;
    TextDocumentState.body(doc).insert(0, [new Y.XmlElement('paragraph')]);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(TextDocumentState.seed());
  });

  it('merges the seed with itself, so two first opens keep one paragraph', () => {
    const doc = TextDocumentState.load([TextDocumentState.seed(), TextDocumentState.seed()]);
    expect(TextDocumentState.paragraphs(doc)).toHaveLength(1);
  });

  // "The live model": concurrent edits merge by character.
  it('keeps every character two people type into one paragraph at once', () => {
    const a = TextDocumentState.load();
    const b = TextDocumentState.load();
    typeInto(a, 0, 0, 'Hello');
    Y.applyUpdate(b, TextDocumentState.encode(a));
    typeInto(a, 0, 5, ' world');
    typeInto(b, 0, 0, 'Oh. ');
    const merged = TextDocumentState.load([
      TextDocumentState.encode(a),
      TextDocumentState.encode(b),
    ]);
    expect(TextDocumentState.paragraphs(merged)).toEqual([{ text: 'Oh. Hello world' }]);
  });

  it('merges updates without a live document, as the room stores them', () => {
    const doc = TextDocumentState.load();
    typeInto(doc, 0, 0, 'Stored');
    const merged = TextDocumentState.merge([TextDocumentState.encode(doc)]);
    expect(TextDocumentState.paragraphs(TextDocumentState.load([merged]))).toEqual(
      Body.of('Stored'),
    );
  });

  it('builds a state from a body, and an empty body keeps one paragraph', () => {
    const state = TextDocumentState.fromBody(Body.of('One', '', 'Three'));
    expect(TextDocumentState.paragraphs(TextDocumentState.load([state]))).toEqual(
      Body.of('One', '', 'Three'),
    );
    const empty = TextDocumentState.fromBody([]);
    expect(TextDocumentState.paragraphs(TextDocumentState.load([empty]))).toEqual(Body.of(''));
  });

  it('reads only paragraphs, and only their text', () => {
    const doc = TextDocumentState.load();
    const body = TextDocumentState.body(doc);
    const paragraph = new Y.XmlElement('paragraph');
    paragraph.insert(0, [new Y.XmlText('a'), new Y.XmlElement('image')]);
    body.insert(1, [paragraph, new Y.XmlElement('table')]);
    const text = paragraph.get(0) as Y.XmlText;
    text.insertEmbed(1, { kind: 'chip' });
    expect(TextDocumentState.paragraphs(doc)).toEqual(Body.of('', 'a'));
  });

  it('refuses bytes that are not an update', () => {
    expect(TextDocumentState.decodes(TextDocumentState.seed())).toBe(true);
    expect(TextDocumentState.decodes(Uint8Array.of(9, 9, 9))).toBe(false);
  });

  // live-editing-and-storage.md "Refused edits": the characters an update would add, read without a document.
  it('counts the characters an update inserts', () => {
    expect(
      TextDocumentState.insertedCharacters(TextDocumentState.fromBody(Body.of('abc', 'de'))),
    ).toBe(5);
    expect(TextDocumentState.insertedCharacters(TextDocumentState.seed())).toBe(0);
  });

  // live-editing-and-storage.md "Reconnecting": a catch-up reads only what it lacks, and learns what the room holds.
  it("answers what a state holds beyond a reader's state vector", () => {
    const reader = TextDocumentState.load([TextDocumentState.fromBody(Body.of('Kept'))]);
    const room = TextDocumentState.load([TextDocumentState.encode(reader)]);
    TextDocumentState.replaceBody(room, Body.of('Kept', 'Added'));
    const state = TextDocumentState.encode(room);
    const vector = TextDocumentState.stateVectorOf(TextDocumentState.encode(reader));
    expect(TextDocumentState.isStateVector(vector)).toBe(true);
    expect(TextDocumentState.isStateVector(Uint8Array.of(200))).toBe(false);
    const missing = TextDocumentState.since(state, vector);
    expect(missing.byteLength).toBeLessThan(state.byteLength);
    Y.applyUpdate(reader, missing);
    expect(TextDocumentState.paragraphs(reader)).toEqual(Body.of('Kept', 'Added'));
  });
});

describe('Body', () => {
  it('reads as plain text and counts its characters', () => {
    const body = Body.of('ab', 'c');
    expect(Body.plainText(body)).toBe('ab\nc');
    expect(Body.characters(body)).toBe(3);
  });
});

// docs/specs/034-text-documents/lists.md "Making a list": a new list's definition in the live state.
describe('TextDocumentState lists', () => {
  it('sets a list by id with its origin, reads it back, and names a new one past the highest', () => {
    const doc = TextDocumentState.load();
    const origins: unknown[] = [];
    doc.on('afterTransaction', (tr) => origins.push(tr.origin));
    const origin = Symbol('lists');
    TextDocumentState.setList(doc, 'L2', ListDefinition.of('check'), origin);
    expect(TextDocumentState.lists(doc)).toEqual({ L2: ListDefinition.of('check') });
    expect(origins).toEqual([origin]);
    expect(TextDocumentState.listsType(doc).size).toBe(1);
    expect(ListDefinition.newId(Object.keys(TextDocumentState.lists(doc)))).toBe('L3');
    expect(ListDefinition.newId(['3', 'Lx'])).toBe('L1');
  });
});

// docs/specs/034-text-documents/page-layout.md "Page setup": the first section's setup in the live state.
describe('TextDocumentState section', () => {
  it("reads a new document's section, sets one with its origin, and reads it back", () => {
    const doc = TextDocumentState.load();
    expect(TextDocumentState.section(doc, 'odf').setup.margins.left).toBe(72);
    const origins: unknown[] = [];
    doc.on('afterTransaction', (tr) => origins.push(tr.origin));
    const origin = Symbol('page');
    const section = TextDocumentState.section(doc, 'ooxml');
    const next = {
      ...section,
      setup: { ...section.setup, margins: { ...section.setup.margins, left: 36 } },
    };
    TextDocumentState.setSection(doc, next, origin);
    expect(TextDocumentState.section(doc, 'ooxml')).toEqual(next);
    expect(TextDocumentState.document(doc, 'ooxml').section).toEqual(next);
    expect(origins[0]).toBe(origin);
    expect(TextDocumentState.metaType(doc).get('section')).toEqual(next);
  });
});

// docs/specs/034-text-documents/page-layout.md "Pageless": the document's, in the live state and its model.
describe('TextDocumentState pageless', () => {
  it('reads pages for a new document, turns pageless on with its origin and off again', () => {
    const doc = TextDocumentState.load();
    expect(TextDocumentState.pageless(doc)).toBe(false);
    expect(TextDocumentState.document(doc, 'odf').pageless).toBeUndefined();
    const origins: unknown[] = [];
    doc.on('afterTransaction', (tr) => origins.push(tr.origin));
    const origin = Symbol('page');
    TextDocumentState.setPageless(doc, true, origin);
    expect(TextDocumentState.pageless(doc)).toBe(true);
    expect(TextDocumentState.document(doc, 'odf').pageless).toBe(true);
    expect(origins[0]).toBe(origin);
    TextDocumentState.setPageless(doc, false);
    expect(TextDocumentState.metaType(doc).has('pageless')).toBe(false);
  });

  it('sets the document’s interval between its default tab stops, with its origin, keeping the rest', () => {
    const doc = TextDocumentState.load();
    const origins: unknown[] = [];
    doc.on('afterTransaction', (tr) => origins.push(tr.origin));
    const origin = Symbol('page');
    const before = TextDocumentState.defaults(doc, 'odf');
    TextDocumentState.setTabInterval(doc, 'odf', 72, origin);
    expect(origins).toEqual([origin]);
    const after = TextDocumentState.defaults(doc, 'odf');
    expect(after.paragraph.tabInterval).toBe(72);
    expect({ ...after, paragraph: { ...after.paragraph, tabInterval: 36 } }).toEqual(before);
    expect(TextDocumentState.document(doc, 'odf').defaults.paragraph.tabInterval).toBe(72);
  });

  it('writes a pageless model into the live state, and a pages one without it', () => {
    const blank = TextDocumentState.document(TextDocumentState.load(), 'odf');
    const pageless = { ...blank, pageless: true as const };
    const stateOf = (document: typeof blank) =>
      TextDocumentState.load([TextDocumentState.fromDocument(document)]);
    expect(TextDocumentState.pageless(stateOf(pageless))).toBe(true);
    expect(TextDocumentState.pageless(stateOf(blank))).toBe(false);
  });
});

// docs/specs/034-text-documents/page-layout.md "Watermark": the document's, in the live state and its model.
describe('TextDocumentState watermark', () => {
  it('reads none for a new document, sets one with its origin and takes it away again', () => {
    const doc = TextDocumentState.load();
    expect(TextDocumentState.watermark(doc)).toBeUndefined();
    const origins: unknown[] = [];
    doc.on('afterTransaction', (tr) => origins.push(tr.origin));
    const origin = Symbol('watermark');
    const watermark = Watermarks.text('DRAFT');
    TextDocumentState.setWatermark(doc, watermark, origin);
    expect(TextDocumentState.watermark(doc)).toEqual(watermark);
    expect(TextDocumentState.document(doc, 'odf').watermark).toEqual(watermark);
    expect(origins[0]).toBe(origin);
    TextDocumentState.setWatermark(doc, undefined);
    expect(TextDocumentState.metaType(doc).has('watermark')).toBe(false);
    expect(TextDocumentState.document(doc, 'odf').watermark).toBeUndefined();
  });
});
