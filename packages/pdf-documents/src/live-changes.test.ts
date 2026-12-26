import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import { pdfDigest } from './digest';
import { PDF_MAX_MARKS, PDF_NAME_MAX_CHARS } from './limits';
import type { PageSource } from './page-source';
import { PDF_ROOTS, PdfLiveChanges } from './live-changes';
import { PdfChange } from './pdf-change';
import { Mark, type Quad } from './mark';
import { PdfThreads } from './threads';

const BLOB = 'a'.repeat(64) as BlobKey;
const QUAD: Quad = [72, 716, 300, 716, 72, 700, 300, 700];
const highlight = (id: string, text = 'words') =>
  Mark.highlight({
    id,
    page: 'p:4',
    quads: [QUAD],
    text,
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
  })!;

/** A person's changes as the updates their document sends. */
function person(): { doc: Y.Doc; sent: Uint8Array[] } {
  const doc = PdfLiveChanges.load();
  const sent: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => sent.push(update));
  return { doc, sent };
}

describe('PdfLiveChanges', () => {
  // live-editing-and-storage.md "Replacing the stored file": the fingerprint.
  it('gives two states that show the same changes one fingerprint, whatever order they arrived in', async () => {
    const ada = person();
    const bob = person();
    PdfLiveChanges.setStored(ada.doc, { blob: BLOB, pages: 3 });
    PdfLiveChanges.addMark(ada.doc, highlight('a'));
    PdfLiveChanges.addMark(bob.doc, highlight('b'));
    const one = PdfLiveChanges.load([...ada.sent, ...bob.sent]);
    const other = PdfLiveChanges.load([...bob.sent, ...ada.sent].reverse());
    const print = await PdfLiveChanges.fingerprint(one);
    expect(print).toMatch(/^[0-9a-f]{64}$/);
    expect(await PdfLiveChanges.fingerprint(other)).toBe(print);
    expect(await PdfLiveChanges.fingerprint(PdfLiveChanges.load(ada.sent))).not.toBe(print);
  });

  it('gives a state another fingerprint once anything it shows is changed, a deletion too', async () => {
    const ada = person();
    PdfLiveChanges.addMark(ada.doc, highlight('a'));
    PdfLiveChanges.addMark(ada.doc, highlight('b'));
    const before = await PdfLiveChanges.fingerprint(ada.doc);
    // A deletion moves no state vector: the fingerprint is what tells.
    const vector = PdfLiveChanges.stateVectorOf(PdfLiveChanges.encode(ada.doc));
    PdfLiveChanges.removeMark(ada.doc, 'b');
    expect(PdfLiveChanges.stateVectorOf(PdfLiveChanges.encode(ada.doc))).toEqual(vector);
    expect(await PdfLiveChanges.fingerprint(ada.doc)).not.toBe(before);
    expect(await PdfLiveChanges.fingerprint(PdfLiveChanges.load())).toMatch(/^[0-9a-f]{64}$/);
  });

  it('holds nothing for a PDF nobody changed', () => {
    const doc = PdfLiveChanges.load([PdfLiveChanges.merge([])]);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    expect(PdfLiveChanges.stored(doc)).toBeNull();
  });

  it("gives every root's shared type but `stored` to undo, so a change to any is taken back and the stored file stays named", () => {
    // live-editing-and-storage.md "Undo": the person's own changes only, newest first; every root but `stored`.
    const doc = PdfLiveChanges.load();
    expect(PdfLiveChanges.roots(doc)).toHaveLength(PDF_ROOTS.length);
    expect(PdfLiveChanges.undoScope(doc)).toHaveLength(PDF_ROOTS.length - 1);
    const undo = new Y.UndoManager(PdfLiveChanges.undoScope(doc), { captureTimeout: 0 });
    doc.transact(() => {
      PdfLiveChanges.setStored(doc, { blob: BLOB, pages: 2 });
      PdfLiveChanges.addMark(doc, highlight('a'));
    });
    PdfLiveChanges.addMark(doc, highlight('b'));
    undo.undo();
    expect(PdfLiveChanges.marks(doc).map((m) => m.id)).toEqual(['a']);
    undo.undo();
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    expect(PdfLiveChanges.stored(doc)).toEqual({ blob: BLOB, pages: 2 });
    expect(undo.canUndo()).toBe(false);
  });

  it('names its stored file, which alone is no change', () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.setStored(doc, { blob: BLOB, pages: 14 });
    expect(PdfLiveChanges.stored(doc)).toEqual({ blob: BLOB, pages: 14 });
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('is a change, with no thread left, over a stored file that holds threads LiveDoc wrote', () => {
    // saving.md "An unchanged file": a thread deleted since is taken out of the file by a bake.
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.setStored(doc, { blob: BLOB, pages: 2, holdsThreads: true });
    expect(PdfLiveChanges.stored(doc)).toEqual({ blob: BLOB, pages: 2, holdsThreads: true });
    expect(PdfLiveChanges.isEmpty(doc)).toBe(false);
    // Whoever names the stored file first, as every change does, keeps what the room said of it.
    PdfLiveChanges.setStored(doc, { blob: BLOB, pages: 2 });
    expect(PdfLiveChanges.stored(doc)?.holdsThreads).toBe(true);
  });

  it('reads no stored file from a key or a page count that is not one', () => {
    const doc = PdfLiveChanges.load();
    doc.getMap('stored').set('blob', 'not a key');
    doc.getMap('stored').set('pages', 3);
    expect(PdfLiveChanges.stored(doc)).toBeNull();
    doc.getMap('stored').set('blob', BLOB);
    doc.getMap('stored').set('pages', 1.5);
    expect(PdfLiveChanges.stored(doc)).toBeNull();
    doc.getMap('stored').set('pages', -1);
    expect(PdfLiveChanges.stored(doc)).toBeNull();
  });

  it('keeps both marks when two people each add one at once', () => {
    const ada = person();
    const ben = person();
    expect(PdfLiveChanges.addMark(ada.doc, highlight('a'))).toBeNull();
    expect(PdfLiveChanges.addMark(ben.doc, highlight('b'))).toBeNull();
    // Each receives the other's updates, in either order.
    for (const update of ben.sent) Y.applyUpdate(ada.doc, update);
    for (const update of ada.sent) Y.applyUpdate(ben.doc, update);
    expect(PdfLiveChanges.marks(ada.doc).map((m) => m.id)).toEqual(['a', 'b']);
    expect(PdfLiveChanges.marks(ben.doc)).toEqual(PdfLiveChanges.marks(ada.doc));
    expect(PdfLiveChanges.isEmpty(ada.doc)).toBe(false);
  });

  it('merges updates in any order to the same marks, without a live document', () => {
    const ada = person();
    PdfLiveChanges.addMark(ada.doc, highlight('a'));
    PdfLiveChanges.addMark(ada.doc, highlight('b'));
    const forward = PdfLiveChanges.merge(ada.sent);
    const backward = PdfLiveChanges.merge([...ada.sent].reverse());
    expect(PdfLiveChanges.marks(PdfLiveChanges.load([forward]))).toEqual(
      PdfLiveChanges.marks(PdfLiveChanges.load([backward])),
    );
    expect(PdfLiveChanges.marks(PdfLiveChanges.load([forward]))).toHaveLength(2);
  });

  it('removes a mark, and changes nothing for one that is not there', () => {
    const ada = person();
    PdfLiveChanges.addMark(ada.doc, highlight('a'));
    const sent = ada.sent.length;
    PdfLiveChanges.removeMark(ada.doc, 'missing');
    expect(ada.sent).toHaveLength(sent);
    PdfLiveChanges.removeMark(ada.doc, 'a');
    expect(PdfLiveChanges.marks(ada.doc)).toEqual([]);
    expect(PdfLiveChanges.isEmpty(ada.doc)).toBe(true);
  });

  // marks.md "Changing a mark": a change is made from the mark as the live changes hold it now.
  it('reads one mark by its id, or null where none is there or it is no mark', () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.addMark(doc, highlight('a'));
    expect(PdfLiveChanges.mark(doc, 'a')).toEqual(highlight('a'));
    expect(PdfLiveChanges.mark(doc, 'missing')).toBeNull();
    doc.getMap<Y.Map<unknown>>('marks').get('a')!.set('opacity', 7);
    expect(PdfLiveChanges.mark(doc, 'a')).toBeNull();
  });

  it('leaves out an entry that is no mark', () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.addMark(doc, highlight('a'));
    const hostile = new Y.Map<unknown>();
    hostile.set('id', 'x');
    hostile.set('kind', 'highlight');
    doc.getMap('marks').set('x', hostile);
    doc.getMap('marks').set('y', 'a string');
    expect(PdfLiveChanges.marks(doc).map((m) => m.id)).toEqual(['a']);
  });

  it('counts the marks the document still takes', () => {
    const doc = PdfLiveChanges.load();
    expect(PdfLiveChanges.marksRoom(doc)).toBe(PDF_MAX_MARKS);
    PdfLiveChanges.addMark(doc, highlight('a'));
    expect(PdfLiveChanges.marksRoom(doc)).toBe(PDF_MAX_MARKS - 1);
  });

  it('refuses a mark past the limit whole, and still takes a change to one it holds', () => {
    const doc = PdfLiveChanges.load();
    const marks = doc.getMap('marks');
    doc.transact(() => {
      for (let n = 0; n < PDF_MAX_MARKS; n += 1) marks.set(`m${n}`, new Y.Map());
    });
    expect(PdfLiveChanges.marksRoom(doc)).toBe(0);
    expect(PdfLiveChanges.addMark(doc, highlight('one-more'))).toBe('pdf_too_many_marks');
    expect(marks.has('one-more')).toBe(false);
    expect(PdfLiveChanges.addMark(doc, highlight('m0'))).toBeNull();
  });

  it('tells a Yjs update and a state vector from other bytes', () => {
    const ada = person();
    PdfLiveChanges.addMark(ada.doc, highlight('a'));
    const state = PdfLiveChanges.encode(ada.doc);
    expect(PdfLiveChanges.decodes(state)).toBe(true);
    expect(PdfLiveChanges.decodes(new Uint8Array([9, 9, 9, 9]))).toBe(false);
    expect(PdfLiveChanges.isStateVector(PdfLiveChanges.stateVectorOf(state))).toBe(true);
    expect(PdfLiveChanges.isStateVector(new Uint8Array([255, 255, 255]))).toBe(false);
  });

  it('answers a catch-up with only what the reader lacks', () => {
    const ada = person();
    PdfLiveChanges.addMark(ada.doc, highlight('a'));
    const before = PdfLiveChanges.encode(ada.doc);
    PdfLiveChanges.addMark(ada.doc, highlight('b'));
    const after = PdfLiveChanges.encode(ada.doc);
    const missing = PdfLiveChanges.since(after, PdfLiveChanges.stateVectorOf(before));
    const reader = PdfLiveChanges.load([before, missing]);
    expect(PdfLiveChanges.marks(reader).map((m) => m.id)).toEqual(['a', 'b']);
    expect(missing.byteLength).toBeLessThan(after.byteLength);
  });
});

describe('pdfDigest', () => {
  it('is never empty, counts the stored pages and gives the words under the marks to search', () => {
    const doc = PdfLiveChanges.load();
    expect(pdfDigest(doc)).toEqual({
      characters: 0,
      words: 0,
      pages: 0,
      hasContent: true,
      searchText: '',
      marks: 0,
      blobKeys: [],
      collab: { actions: [], threads: [] },
    });
    PdfLiveChanges.setStored(doc, { blob: BLOB, pages: 14 });
    PdfLiveChanges.addMark(doc, highlight('a', 'trace trees'));
    PdfLiveChanges.addMark(doc, highlight('b', ''));
    PdfLiveChanges.addMark(doc, highlight('c', 'type maps'));
    expect(pdfDigest(doc)).toMatchObject({
      pages: 14,
      searchText: 'trace trees\ntype maps',
      marks: 3,
    });
  });

  // starting-and-finding.md "Finding it": the Details view counts the pages as they stand.
  it('counts the pages as they stand: less those deleted, with those inserted', () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.setStored(doc, { blob: BLOB, pages: 3 });
    const file = 'b'.repeat(64) as BlobKey;
    PdfChange.apply(doc, PdfChange.deletePage('p:4', null, 'Ada')!);
    PdfChange.apply(doc, PdfChange.insertPage('n:a', { rank: '0001i', from: { file, index: 0 } }));
    PdfChange.apply(doc, PdfChange.insertPage('n:b', { rank: '0002i', from: { file, index: 1 } }));
    PdfChange.apply(doc, PdfChange.deletePage('n:b', PdfLiveChanges.pageEntry(doc, 'n:b'), 'Ada')!);
    expect(pdfDigest(doc).pages).toBe(3);
    PdfChange.apply(doc, PdfChange.deletePage('p:7', null, 'Ada')!);
    expect(pdfDigest(doc).pages).toBe(2);
  });

  // inbox.md §2.7: the threads' rows in the collaboration index, by their marks, keys left for the api.
  it('gives its threads’ rows, labelled by their marks, with no team', () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.addMark(doc, highlight('a', 'trace trees'));
    PdfThreads.begin(
      doc,
      'a',
      { id: 'c1', text: 'Why?', at: 5, author: { key: 'k-ada', name: 'Ada', colour: '#112233' } },
      null,
    );
    const { collab } = pdfDigest(doc);
    expect(collab.threads).toEqual([
      expect.objectContaining({
        elementId: 'a',
        elementLabel: 'trace trees',
        participantIds: ['k-ada'],
      }),
    ]);
    expect(collab.actions).toEqual([]);
  });

  // blob-store.md "Holds and retention": a PDF tab holds the file its Pinned files name.
  it('names a Pinned file’s file among its blobs', () => {
    const doc = PdfLiveChanges.load();
    const key = 'b'.repeat(64) as BlobKey;
    PdfLiveChanges.addMark(
      doc,
      Mark.pinned({
        id: 'p',
        page: 'p:1',
        rect: [0, 0, 20, 20],
        colour: '#fdf1a9',
        opacity: 1,
        author: 'Ada',
        createdAt: 1,
        file: { key, name: 'terms.txt', size: 5, type: 'text/plain' },
      })!,
    );
    expect(pdfDigest(doc).blobKeys).toEqual([key]);
  });

  // blob-store.md "Holds and retention": a PDF tab holds the pictures its marks name.
  it('names each picture its marks name once, in order', () => {
    const doc = PdfLiveChanges.load();
    const custom = (id: string, key: string) =>
      Mark.stamp({
        id,
        page: 'p:1',
        rect: [0, 0, 10, 10],
        stamp: 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a',
        lines: ['Paid'],
        picture: { key: key as BlobKey, type: 'png', width: 4, height: 4 },
        colour: '#000000',
        opacity: 1,
        author: 'Ada',
        createdAt: 1,
      })!;
    PdfLiveChanges.addMark(doc, custom('a', 'f'.repeat(64)));
    PdfLiveChanges.addMark(doc, custom('b', 'c'.repeat(64)));
    PdfLiveChanges.addMark(doc, custom('c', 'f'.repeat(64)));
    PdfLiveChanges.addMark(doc, highlight('d', 'words'));
    expect(pdfDigest(doc).blobKeys).toEqual(['c'.repeat(64), 'f'.repeat(64)]);
  });

  // blob-store.md "Holds and retention": a tab holds the pictures its field values name.
  it('names each picture a field value holds, once, beside the marks’ pictures', () => {
    const doc = PdfLiveChanges.load();
    const photo = (field: string, key: string) =>
      PdfChange.apply(
        doc,
        PdfChange.fill({
          field,
          value: '',
          by: 'Ada',
          at: 1,
          picture: { key: key as BlobKey, type: 'jpeg', width: 8, height: 8 },
        }),
      );
    photo('photo', 'd'.repeat(64));
    photo('badge', 'd'.repeat(64));
    photo('logo', 'e'.repeat(64));
    expect(pdfDigest(doc).blobKeys).toEqual(['d'.repeat(64), 'e'.repeat(64)]);
  });

  // blob-store.md "Holds and retention": a tab holds the PDFs its inserted pages come from, a deleted page's too.
  it('names each PDF an inserted page comes from, once', () => {
    const doc = PdfLiveChanges.load();
    const file = 'f'.repeat(64) as BlobKey;
    PdfChange.apply(doc, PdfChange.insertPage('n:a', { rank: '0001i', from: { file, index: 0 } }));
    PdfChange.apply(doc, PdfChange.insertPage('n:b', { rank: '0002i', from: { file, index: 3 } }));
    PdfChange.apply(doc, PdfChange.insertPage('n:c', { rank: '0003i', from: { size: [9, 9] } }));
    PdfChange.apply(doc, { root: 'pages', id: 'n:b', set: { deleted: true }, unset: [] });
    expect(pdfDigest(doc).blobKeys).toEqual([file]);
    expect(PdfLiveChanges.pagePlaces(doc).get('n:a')?.from).toEqual({ file, index: 0 });
  });

  // live-editing-and-storage.md "The layout": An inserted page's `bookmark`, a page of another file's alone.
  it('reads the bookmark title of a page of another file, and none that is out of bounds or elsewhere', () => {
    const doc = PdfLiveChanges.load();
    const file = 'f'.repeat(64) as BlobKey;
    const put = (page: `n:${string}`, from: PageSource, bookmark: unknown) =>
      PdfChange.apply(doc, { root: 'pages', id: page, put: { rank: '0001i', from, bookmark } });
    put('n:a', { file, index: 0 }, 'Scan');
    put('n:b', { file, index: 1 }, '   ');
    put('n:c', { file, index: 2 }, 'x'.repeat(PDF_NAME_MAX_CHARS + 1));
    put('n:d', { size: [9, 9] }, 'Blank');
    const places = PdfLiveChanges.pagePlaces(doc);
    expect(places.get('n:a')?.bookmark).toBe('Scan');
    expect(['n:b', 'n:c', 'n:d'].map((name) => places.get(name as never)?.bookmark)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });
});

// The api Worker loads this module: nothing may draw random numbers while it loads (a live document does).
describe('loading the module', () => {
  it('draws no random numbers, and knows the empty state as Yjs writes it', async () => {
    const random = vi.spyOn(crypto, 'getRandomValues');
    vi.resetModules();
    const fresh = await import('./live-changes');
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
    expect(fresh.PdfLiveChanges.merge([])).toEqual(Y.encodeStateAsUpdate(new Y.Doc()));
  });
});

// building-fields.md "Tab order and calculation order": each page's tab order set, by name, beside its other
// properties; an entry that is no order is none.
describe('a page’s tab order set', () => {
  it('is read by page, set only where it changes, the page’s turn kept', () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.turnPage('p:4', null, 90)!);
    const held = doc.getMap<Y.Map<unknown>>('pages').get('p:4')!.toJSON();
    PdfChange.apply(doc, PdfChange.setPageTabs('p:4', held, 'rows')!);
    expect(PdfLiveChanges.pageTabs(doc)).toEqual(new Map([['p:4', 'rows']]));
    expect(PdfLiveChanges.pageTurns(doc)).toEqual(new Map([['p:4', 90]]));
    const now = doc.getMap<Y.Map<unknown>>('pages').get('p:4')!.toJSON();
    expect(PdfChange.setPageTabs('p:4', now, 'rows')).toBeNull();
    PdfChange.apply(doc, PdfChange.setPageTabs('p:5', null, 'sideways' as 'rows')!);
    expect(PdfLiveChanges.pageTabs(doc).has('p:5')).toBe(false);
  });
});

describe('a page’s order by hand', () => {
  it('is read with its order, and an order set after it takes its order away', () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.setPageTabs('p:4', null, { hand: ['a#0', 'b#0'] })!);
    expect(PdfLiveChanges.pageTabs(doc)).toEqual(new Map([['p:4', { hand: ['a#0', 'b#0'] }]]));
    const held = doc.getMap<Y.Map<unknown>>('pages').get('p:4')!.toJSON();
    expect(PdfChange.setPageTabs('p:4', held, { hand: ['a#0', 'b#0'] })).toBeNull();
    PdfChange.apply(doc, PdfChange.setPageTabs('p:4', held, 'rows')!);
    expect(doc.getMap<Y.Map<unknown>>('pages').get('p:4')!.toJSON()).toEqual({ tabs: 'rows' });
  });
});

// building-fields.md 'Tab order and calculation order': The order set, the document root's entry calculationOrder.
describe('the calculation order set', () => {
  it('is read as set, put whole, and only where it changes', () => {
    const doc = PdfLiveChanges.load();
    expect(PdfLiveChanges.calculationOrder(doc)).toBeNull();
    PdfChange.apply(doc, PdfChange.setCalculationOrder(null, ['Sub', 'Total'])!);
    expect(PdfLiveChanges.calculationOrder(doc)).toEqual(['Sub', 'Total']);
    const held = PdfLiveChanges.calculationOrder(doc);
    expect(PdfChange.setCalculationOrder(held, ['Sub', 'Total'])).toBeNull();
    PdfChange.apply(doc, PdfChange.setCalculationOrder(held, ['Total', 'Sub'])!);
    expect(PdfLiveChanges.calculationOrder(doc)).toEqual(['Total', 'Sub']);
  });

  it('reads a malformed order as none', () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, { root: 'document', id: 'calculationOrder', put: { order: ['a', 'a'] } });
    expect(PdfLiveChanges.calculationOrder(doc)).toBeNull();
  });
});

describe('live changes that hold what no page writes', () => {
  const readers: readonly (keyof typeof PdfLiveChanges)[] = [
    'marks',
    'fieldValues',
    'textBoxEdits',
    'addedShapes',
    'addedPictures',
    'addedLinks',
    'headerFooters',
    'watermarks',
    'backgrounds',
    'removed',
    'pageTurns',
    'pageBoxes',
    'recognised',
    'pagePlaces',
  ];
  const oddities: readonly (() => unknown)[] = [
    () => 5,
    () => null,
    () => 'x',
    () => ({ kind: 'mark' }),
    () => [1],
    () => new Y.Array(),
    () => new Y.Text('x'),
    () => new Y.XmlElement('p'),
    () => new Y.Map(),
  ];
  const holding = (root: (typeof PDF_ROOTS)[number], odd: () => unknown) => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.addMark(doc, highlight('m1'));
    PdfThreads.begin(
      doc,
      'm1',
      { id: 'c1', text: 'hi', at: 1, author: { name: 'Ada', colour: '#111' } },
      null,
    );
    doc.getMap<unknown>(root).set('p:1', odd());
    return doc;
  };

  it('reads all the rest of it, whatever stands in whichever root', () => {
    for (const root of PDF_ROOTS)
      for (const odd of oddities) {
        const doc = holding(root, odd);
        for (const reader of readers)
          expect(() => (PdfLiveChanges[reader] as (doc: Y.Doc) => unknown)(doc)).not.toThrow();
        expect(PdfLiveChanges.marks(doc).map((mark) => mark.id)).toEqual(['m1']);
        expect(PdfThreads.read(doc).map((thread) => thread.mark)).toEqual(['m1']);
      }
  });

  it('lets a field be filled and cleared over an entry that is none', () => {
    const value = { field: 'p:1', value: 'Ada', by: 'Ada', at: 1 };
    for (const odd of oddities) {
      const doc = holding('fieldValues', odd);
      expect(PdfLiveChanges.fieldValues(doc)).toEqual([]);
      expect(() => PdfChange.inverse(doc, PdfChange.fill(value))).not.toThrow();
      expect(PdfChange.apply(doc, PdfChange.fill(value))).toBeNull();
      expect(PdfLiveChanges.fieldValues(doc)).toEqual([value]);
      const other = holding('fieldValues', odd);
      PdfChange.apply(other, PdfChange.clearField('p:1'));
      expect(other.getMap('fieldValues').size).toBe(0);
    }
  });
});
