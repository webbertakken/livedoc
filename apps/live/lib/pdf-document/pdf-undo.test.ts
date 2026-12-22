import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  Mark,
  ObjectName,
  PageName,
  PDF_UNDO_GROUP_MS,
  PdfChange,
  PdfLiveChanges,
} from '@livedoc/pdf-documents';
import { PDF_CARRY_ORIGIN } from './pdf-carry';
import { PDF_LOCAL_ORIGIN, pdfUndo, type PdfUndoPlace } from './pdf-undo';

// docs/specs/035-pdf-documents/live-editing-and-storage.md "Undo".

const BLOB = 'a'.repeat(64) as BlobKey;
const page = PageName.ofObject(3);
const other = PageName.ofObject(9);
const highlight = (id: string, on: PageName = page) =>
  Mark.highlight({
    id,
    page: on,
    quads: [[72, 720, 172, 720, 72, 700, 172, 700]],
    text: 'The quick',
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
  })!;
const ids = (doc: Y.Doc) => PdfLiveChanges.marks(doc).map((mark) => mark.id);
const add = (doc: Y.Doc, id: string, on: PageName = page) =>
  PdfChange.apply(doc, PdfChange.addMark(highlight(id, on)), PDF_LOCAL_ORIGIN);

/** A clock the test moves: `pass` lets `ms` go by. */
function clock() {
  let at = 1_795_000_000_000;
  return { now: () => at, pass: (ms: number) => void (at += ms) };
}

/** A person's document and their undo, with a mark made as one step each. */
function person() {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const mark = (id: string, on: PageName = page) => undo.step({ page: on }, () => add(doc, id, on));
  return { doc, undo, mark };
}

describe('pdfUndo', () => {
  it('takes back the person’s own changes, newest first, and makes them again', () => {
    const { doc, undo, mark } = person();
    mark('a');
    mark('b');
    undo.undo();
    expect(ids(doc)).toEqual(['a']);
    undo.undo();
    expect(ids(doc)).toEqual([]);
    undo.redo();
    undo.redo();
    expect(PdfLiveChanges.marks(doc)).toEqual([highlight('a'), highlight('b')]);
  });

  it('makes one act one step, however quickly the next follows', () => {
    const { doc, undo, mark } = person();
    mark('a');
    mark('b');
    undo.undo();
    expect(ids(doc)).toEqual(['a']);
  });

  it('makes what is changed within the group’s time one step, and what follows it another', () => {
    const time = clock();
    const doc = PdfLiveChanges.load();
    const undo = pdfUndo(doc, { now: time.now });
    add(doc, 'a');
    time.pass(PDF_UNDO_GROUP_MS - 1);
    add(doc, 'b');
    time.pass(PDF_UNDO_GROUP_MS);
    add(doc, 'c');
    undo.undo();
    expect(ids(doc)).toEqual(['a', 'b']);
    undo.undo();
    expect(ids(doc)).toEqual([]);
  });

  it('never takes back another person’s change', () => {
    const { doc, undo, mark } = person();
    mark('mine');
    const grace = PdfLiveChanges.load();
    PdfChange.apply(grace, PdfChange.addMark(highlight('hers')));
    Y.applyUpdate(doc, PdfLiveChanges.encode(grace), 'room');
    undo.undo();
    undo.undo();
    expect(ids(doc)).toEqual(['hers']);
  });

  it('passes over a step whose mark another person removed, and takes back the one before it', () => {
    const { doc, undo, mark } = person();
    mark('first');
    mark('second');
    const grace = PdfLiveChanges.load([PdfLiveChanges.encode(doc)]);
    PdfChange.apply(grace, PdfChange.removeMark('second'));
    Y.applyUpdate(doc, PdfLiveChanges.encode(grace), 'room');
    undo.undo();
    expect(ids(doc)).toEqual([]);
    expect(undo.get().canUndo).toBe(false);
  });

  it('never writes over a value another person has given since', () => {
    const { doc, undo } = person();
    const filled = (value: string, by: string) => ({ field: 'city', value, by, at: 1 });
    undo.step({ page }, () =>
      PdfChange.apply(doc, PdfChange.fill(filled('London', 'Ada')), PDF_LOCAL_ORIGIN),
    );
    const grace = PdfLiveChanges.load([PdfLiveChanges.encode(doc)]);
    PdfChange.apply(grace, PdfChange.fill(filled('Arlington', 'Grace')));
    Y.applyUpdate(doc, PdfLiveChanges.encode(grace), 'room');
    undo.undo();
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([filled('Arlington', 'Grace')]);
  });

  it('leaves the stored file named when the first change is taken back', () => {
    const { doc, undo } = person();
    undo.step({ page }, () =>
      doc.transact(() => {
        PdfLiveChanges.setStored(doc, { blob: BLOB, pages: 2 });
        add(doc, 'a');
      }, PDF_LOCAL_ORIGIN),
    );
    undo.undo();
    expect(ids(doc)).toEqual([]);
    expect(PdfLiveChanges.stored(doc)).toEqual({ blob: BLOB, pages: 2 });
  });

  it('makes a carried change no step', () => {
    const { doc, undo } = person();
    PdfChange.apply(doc, PdfChange.addMark(highlight('carried')), PDF_CARRY_ORIGIN);
    expect(undo.get()).toEqual({ canUndo: false, canRedo: false, replaced: false });
    undo.undo();
    expect(ids(doc)).toEqual(['carried']);
  });

  it('says where a step was made when it is taken back, and when it is made again', () => {
    const { undo, mark } = person();
    const returned: PdfUndoPlace[] = [];
    const off = undo.onReturn((place) => returned.push(place));
    mark('a', page);
    mark('b', other);
    undo.undo();
    undo.undo();
    undo.redo();
    undo.redo();
    undo.undo();
    expect(returned.map((place) => place.page)).toEqual([other, page, page, other, other]);
    off();
    undo.redo();
    expect(returned).toHaveLength(5);
  });

  it('puts back what was selected as a step began, when it is taken back and made again', () => {
    const { undo, mark } = person();
    // A surface's selection: the marks selected, kept by page name, put back on the page's index as it now is.
    let selected: { page: PageName; ids: string[] } = { page: other, ids: ['x'] };
    const putBack: { index: number; ids: string[] }[] = [];
    undo.keep(() => {
      const held = selected;
      return (indexOf) => putBack.push({ index: indexOf(held.page), ids: held.ids });
    });
    undo.onReturn((_, selection) => selection((name) => (name === other ? 1 : 0)));
    mark('a');
    selected = { page, ids: ['a'] };
    mark('b');
    selected = { page, ids: ['b'] };
    undo.undo();
    undo.undo();
    undo.redo();
    expect(putBack).toEqual([
      { index: 0, ids: ['a'] },
      { index: 1, ids: ['x'] },
      { index: 1, ids: ['x'] },
    ]);
  });

  it('reads what is selected as an open step opens, and no longer from a keeper let go', () => {
    const { doc, undo } = person();
    const kept = vi.fn(() => () => {});
    const letGo = vi.fn(() => () => {});
    undo.keep(kept);
    undo.keep(letGo)();
    const open = undo.open({ page });
    add(doc, 'a');
    add(doc, 'b');
    open.close();
    expect(kept).toHaveBeenCalledTimes(1);
    expect(letGo).not.toHaveBeenCalled();
  });

  it('says nowhere for a change made outside a step', () => {
    const { doc, undo } = person();
    const returned = vi.fn();
    undo.onReturn(returned);
    add(doc, 'a');
    undo.undo();
    expect(ids(doc)).toEqual([]);
    expect(returned).not.toHaveBeenCalled();
  });

  it('ends a step that throws, so the next change is a step of its own', () => {
    const { doc, undo, mark } = person();
    expect(() =>
      undo.step({ page }, () => {
        add(doc, 'a');
        throw new Error('the act failed');
      }),
    ).toThrow('the act failed');
    const returned = vi.fn();
    undo.onReturn(returned);
    add(doc, 'b');
    undo.undo();
    expect(ids(doc)).toEqual(['a']);
    expect(returned).not.toHaveBeenCalled();
    mark('c');
    expect(ids(doc)).toEqual(['a', 'c']);
  });

  it('says whether there is a step to take back or make again, telling only when that changes', () => {
    const { undo, mark } = person();
    const told = vi.fn();
    const off = undo.subscribe(told);
    const none = undo.get();
    expect(none).toEqual({ canUndo: false, canRedo: false, replaced: false });
    mark('a');
    expect(undo.get()).toEqual({ canUndo: true, canRedo: false, replaced: false });
    const one = undo.get();
    mark('b');
    expect(undo.get()).toBe(one);
    expect(told).toHaveBeenCalledTimes(1);
    undo.undo();
    expect(undo.get()).toEqual({ canUndo: true, canRedo: true, replaced: false });
    undo.undo();
    expect(undo.get()).toEqual({ canUndo: false, canRedo: true, replaced: false });
    // A new change ends what could be made again.
    mark('c');
    expect(undo.get()).toEqual({ canUndo: true, canRedo: false, replaced: false });
    off();
    const calls = told.mock.calls.length;
    undo.undo();
    expect(told).toHaveBeenCalledTimes(calls);
  });

  it('says it follows a replacement of the stored file, with a step and without', () => {
    const doc = PdfLiveChanges.load();
    const undo = pdfUndo(doc, { replaced: true });
    expect(undo.get().replaced).toBe(true);
    undo.step({ page }, () => add(doc, 'a'));
    expect(undo.get()).toEqual({ canUndo: true, canRedo: false, replaced: true });
    undo.undo();
    expect(undo.get()).toEqual({ canUndo: false, canRedo: true, replaced: true });
  });

  it('watches nothing once destroyed', () => {
    const { doc, undo, mark } = person();
    const told = vi.fn();
    undo.subscribe(told);
    undo.destroy();
    mark('a');
    expect(told).not.toHaveBeenCalled();
    undo.undo();
    expect(ids(doc)).toEqual(['a']);
  });
});

// "A mark as it is made": typing a box, from its first character to its end, is one step however long it took.
describe('pdfUndo, an open step', () => {
  it('joins every change made while open into one step, past the group’s time', () => {
    const time = clock();
    const doc = PdfLiveChanges.load();
    const undo = pdfUndo(doc, { now: time.now });
    add(doc, 'a');
    const open = undo.open({ page });
    add(doc, 'b');
    time.pass(PDF_UNDO_GROUP_MS);
    add(doc, 'c');
    open.close();
    add(doc, 'd');
    undo.undo();
    expect(ids(doc)).toEqual(['a', 'b', 'c']);
    undo.undo();
    expect(ids(doc)).toEqual(['a']);
  });

  it('groups again by the group’s time once closed', () => {
    const time = clock();
    const doc = PdfLiveChanges.load();
    const undo = pdfUndo(doc, { now: time.now });
    undo.open({ page }).close();
    add(doc, 'a');
    time.pass(PDF_UNDO_GROUP_MS);
    add(doc, 'b');
    undo.undo();
    expect(ids(doc)).toEqual(['a']);
  });

  it('says where the step was made when it is taken back', () => {
    const { doc, undo } = person();
    const returned: PdfUndoPlace[] = [];
    undo.onReturn((place) => returned.push(place));
    const open = undo.open({ page: other });
    add(doc, 'a', other);
    open.close();
    undo.undo();
    expect(returned).toEqual([{ page: other }]);
  });

  it('leaves no step when discarded, the step before it kept', () => {
    const { doc, undo, mark } = person();
    mark('a');
    const open = undo.open({ page });
    add(doc, 'b');
    PdfChange.apply(doc, PdfChange.removeMark('b'), PDF_LOCAL_ORIGIN);
    open.discard();
    expect(undo.get()).toEqual({ canUndo: true, canRedo: false, replaced: false });
    undo.undo();
    expect(ids(doc)).toEqual([]);
    expect(undo.get().canUndo).toBe(false);
  });

  it('takes no earlier step off when discarded with nothing changed', () => {
    const { doc, undo, mark } = person();
    mark('a');
    undo.open({ page }).discard();
    undo.undo();
    expect(ids(doc)).toEqual([]);
  });

  it('closes the step open before it, when another opens', () => {
    const { doc, undo } = person();
    undo.open({ page });
    add(doc, 'a');
    const second = undo.open({ page });
    add(doc, 'b');
    second.close();
    undo.undo();
    expect(ids(doc)).toEqual(['a']);
  });

  it('brings back a Text’s words when the step is made again', () => {
    const { doc, undo } = person();
    const text = Mark.text({
      id: 't',
      page,
      colour: '#ff0000',
      opacity: 1,
      author: 'Ada',
      createdAt: 1,
      rect: [72, 700, 272, 730],
      words: 'H',
      size: 12,
    })!;
    const open = undo.open({ page });
    PdfChange.apply(doc, PdfChange.addMark(text), PDF_LOCAL_ORIGIN);
    PdfChange.apply(doc, PdfChange.changeMark('t', { words: 'Hi there' }), PDF_LOCAL_ORIGIN);
    open.close();
    undo.undo();
    expect(ids(doc)).toEqual([]);
    undo.redo();
    expect(PdfLiveChanges.mark(doc, 't')).toEqual({ ...text, words: 'Hi there' });
  });
});

// editing-text.md "Together": two edits to one box, the later winning; the other kept in its maker's undo.
describe('pdfUndo, two people writing one text box', () => {
  const look = ObjectName.of(4);
  const boxEdit = (text: string) =>
    PdfChange.editTextBox(page, { kind: 'text', lines: [[look]], runs: [{ text, look }] });
  const words = (doc: Y.Doc) =>
    PdfLiveChanges.textBoxEdits(doc).map(({ edit }) =>
      edit.kind === 'text' ? edit.runs.map((run) => run.text).join('') : null,
    );
  const hear = (from: Y.Doc, to: Y.Doc) => Y.applyUpdate(to, PdfLiveChanges.encode(from));

  it('leaves the later words standing where the earlier writer undoes', () => {
    const ada = person();
    const grace = person();
    ada.undo.step({ page }, () => PdfChange.apply(ada.doc, boxEdit('Ada’s'), PDF_LOCAL_ORIGIN));
    hear(ada.doc, grace.doc);
    grace.undo.step({ page }, () =>
      PdfChange.apply(grace.doc, boxEdit('Grace’s'), PDF_LOCAL_ORIGIN),
    );
    hear(grace.doc, ada.doc);
    ada.undo.undo();
    hear(ada.doc, grace.doc);
    expect(words(ada.doc)).toEqual(['Grace’s']);
    expect(words(grace.doc)).toEqual(['Grace’s']);
    // The later writer's undo takes theirs back to the words they wrote over.
    grace.undo.undo();
    hear(grace.doc, ada.doc);
    expect(words(grace.doc)).toEqual(['Ada’s']);
    expect(words(ada.doc)).toEqual(['Ada’s']);
  });
});
