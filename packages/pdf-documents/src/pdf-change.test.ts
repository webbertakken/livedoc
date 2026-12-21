import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import { PDF_MAX_MARKS } from './limits';
import { PdfCertifiedChanges } from './certified-changes';
import { PdfLiveChanges } from './live-changes';
import { Mark } from './mark';
import { PageName } from './page-name';
import { PdfChange, PdfChangeset } from './pdf-change';
import { TextBoxEntry } from './text-box-entry';
import { ADDED_LOOK, AddedTextBox } from './added-text-box';

const page = PageName.ofObject(3);
const highlight = (id: string) =>
  Mark.highlight({
    id,
    page,
    quads: [[72, 720, 172, 720, 72, 700, 172, 700]],
    text: 'The quick',
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: Date.UTC(2026, 10, 22),
  })!;
const filled = (value: string | string[], by = 'Ada') => ({
  field: 'applicant.city',
  value,
  by,
  at: Date.UTC(2026, 10, 22),
});
/** The state as plain values, to tell two states are the same. */
const state = (doc: Y.Doc) => ({
  marks: PdfLiveChanges.marks(doc),
  fieldValues: PdfLiveChanges.fieldValues(doc),
  removed: [...PdfLiveChanges.removed(doc)],
  turns: [...PdfLiveChanges.pageTurns(doc)],
});
/** Makes a change and answers what takes it back. */
const made = (doc: Y.Doc, change: PdfChange) => {
  const back = PdfChange.inverse(doc, change);
  expect(PdfChange.apply(doc, change)).toBeNull();
  return back;
};

// live-editing-and-storage.md "A change and what takes it back"
describe('a change', () => {
  it('adds a mark, and is taken back by removing it', () => {
    const doc = PdfLiveChanges.load();
    const back = made(doc, PdfChange.addMark(highlight('m1')));
    expect(PdfLiveChanges.marks(doc)).toEqual([highlight('m1')]);
    made(doc, back!);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('changes only what is given of a mark, and is taken back by what the mark held', () => {
    const doc = PdfLiveChanges.load();
    made(doc, PdfChange.addMark(highlight('m1')));
    const before = state(doc);
    const back = made(doc, PdfChange.changeMark('m1', { colour: '#bfe3ff', opacity: 0.5 }));
    expect(PdfLiveChanges.marks(doc)).toEqual([
      { ...highlight('m1'), colour: '#bfe3ff', opacity: 0.5 },
    ]);
    expect(back).toEqual({
      root: 'marks',
      id: 'm1',
      set: { colour: '#fdf1a9', opacity: 1 },
      unset: [],
    });
    made(doc, back!);
    expect(state(doc)).toEqual(before);
  });

  it('removes a mark, and is taken back by putting back all it held', () => {
    const doc = PdfLiveChanges.load();
    made(doc, PdfChange.addMark(highlight('m1')));
    const back = made(doc, PdfChange.removeMark('m1'));
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    made(doc, back!);
    expect(PdfLiveChanges.marks(doc)).toEqual([highlight('m1')]);
  });

  it('fills a field, fills it again, and each is taken back to what was there', () => {
    const doc = PdfLiveChanges.load();
    const first = made(doc, PdfChange.fill(filled('Delft')));
    const second = made(doc, PdfChange.fill(filled(['Dutch', 'English'], 'Grace')));
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([filled(['Dutch', 'English'], 'Grace')]);
    made(doc, second!);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([filled('Delft')]);
    made(doc, first!);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([]);
  });

  it('gives a field back the stored file’s value, and is taken back by the value filled', () => {
    const doc = PdfLiveChanges.load();
    made(doc, PdfChange.fill(filled('Delft')));
    const back = made(doc, PdfChange.clearField('applicant.city'));
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([]);
    made(doc, back!);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([filled('Delft')]);
  });

  it('deletes a mark of the stored file by naming it, and restores it by forgetting the name', () => {
    const doc = PdfLiveChanges.load();
    const back = made(doc, PdfChange.removeFromFile('o:13', 'mark'));
    expect([...PdfLiveChanges.removed(doc)]).toEqual([['o:13', 'mark']]);
    expect(back).toEqual(PdfChange.restoreFromFile('o:13'));
    made(doc, back!);
    expect(PdfLiveChanges.removed(doc).size).toBe(0);
  });

  // live-editing-and-storage.md "The layout": The page order.
  it('moves a page by its rank alone, keeping its turn, and is taken back to where it stood', () => {
    const doc = PdfLiveChanges.load();
    made(doc, PdfChange.turnPage(page, null, 90)!);
    const moved = made(
      doc,
      PdfChange.movePage(page, PdfLiveChanges.pageEntry(doc, page), '0001r')!,
    );
    expect(PdfLiveChanges.pageEntry(doc, page)).toEqual({ rotation: 90, rank: '0001r' });
    expect(PdfLiveChanges.pagesMoved(doc)).toBe(true);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    expect(PdfChange.movePage(page, PdfLiveChanges.pageEntry(doc, page), '0001r')).toBeNull();
    made(doc, moved!);
    expect(PdfLiveChanges.pageEntry(doc, page)).toEqual({ rotation: 90 });
    expect(PdfLiveChanges.pagesMoved(doc)).toBe(false);
    expect(PdfChange.turnPage(page, PdfLiveChanges.pageEntry(doc, page), 90)).toBeNull();
  });

  // live-editing-and-storage.md "The layout": A deleted page.
  it('deletes a page by its entry, saying who, keeping its turn, and is taken back', () => {
    const doc = PdfLiveChanges.load();
    made(doc, PdfChange.turnPage(page, null, 90)!);
    const deleted = made(
      doc,
      PdfChange.deletePage(page, PdfLiveChanges.pageEntry(doc, page), 'Ada')!,
    );
    expect(PdfLiveChanges.pageEntry(doc, page)).toEqual({
      rotation: 90,
      deleted: true,
      deletedBy: 'Ada',
    });
    expect(PdfLiveChanges.pagePlaces(doc).get(page)).toEqual({ deleted: true, deletedBy: 'Ada' });
    expect(PdfLiveChanges.pagesDeleted(doc)).toBe(true);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    expect(PdfChange.deletePage(page, PdfLiveChanges.pageEntry(doc, page), 'Bo')).toBeNull();
    made(doc, deleted!);
    expect(PdfLiveChanges.pageEntry(doc, page)).toEqual({ rotation: 90 });
    expect(PdfLiveChanges.pagesDeleted(doc)).toBe(false);
    // A page with no entry yet is put whole; a name past a mark's author's length is cut.
    const fresh = PdfLiveChanges.load();
    made(fresh, PdfChange.deletePage(page, null, 'x'.repeat(300))!);
    expect(PdfLiveChanges.pagePlaces(fresh).get(page)?.deletedBy).toHaveLength(255);
  });

  it('reads a deletedBy that is no name as none', () => {
    const doc = PdfLiveChanges.load();
    made(doc, { root: 'pages', id: page, put: { deleted: true, deletedBy: 7 } });
    expect(PdfLiveChanges.pagePlaces(doc).get(page)).toEqual({ deleted: true });
  });

  // live-editing-and-storage.md "A page's own changes": a page's boxes; organising-pages.md "Rotating, cropping and
  // resizing": Reset gives the page its own boxes back.
  it('sets a page’s boxes one at a time, keeping its turn, resets them all, and is taken back', () => {
    const doc = PdfLiveChanges.load();
    made(doc, PdfChange.turnPage(page, null, 90)!);
    const cropped = made(
      doc,
      PdfChange.setPageBox(page, PdfLiveChanges.pageEntry(doc, page), 'crop', [10, 20, 300, 400])!,
    );
    made(
      doc,
      PdfChange.setPageBox(page, PdfLiveChanges.pageEntry(doc, page), 'trim', [0, 0, 200, 200])!,
    );
    expect([...PdfLiveChanges.pageBoxes(doc)]).toEqual([
      [page, { crop: [10, 20, 300, 400], trim: [0, 0, 200, 200] }],
    ]);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    expect(
      PdfChange.setPageBox(page, PdfLiveChanges.pageEntry(doc, page), 'crop', [10, 20, 300, 400]),
    ).toBeNull();
    const reset = made(doc, PdfChange.resetPageBoxes(page, PdfLiveChanges.pageEntry(doc, page))!);
    expect(PdfLiveChanges.pageEntry(doc, page)).toEqual({ rotation: 90 });
    expect(PdfLiveChanges.pageBoxes(doc).size).toBe(0);
    expect(PdfChange.resetPageBoxes(page, PdfLiveChanges.pageEntry(doc, page))).toBeNull();
    expect(PdfChange.resetPageBoxes(page, null)).toBeNull();
    made(doc, reset!);
    expect(PdfLiveChanges.pageBoxes(doc).get(page)?.trim).toEqual([0, 0, 200, 200]);
    // A page with no entry yet is put whole; the crop taken back leaves the trim.
    const fresh = PdfLiveChanges.load();
    made(fresh, PdfChange.setPageBox(page, null, 'art', [0, 0, 50, 50])!);
    expect(PdfLiveChanges.pageEntry(fresh, page)).toEqual({ art: [0, 0, 50, 50] });
    made(doc, cropped!);
    expect(PdfLiveChanges.pageBoxes(doc).get(page)).toEqual({ trim: [0, 0, 200, 200] });
  });

  it('sets a page’s sheet and crop box at once, only what changes, and Reset takes the sheet back too', () => {
    const doc = PdfLiveChanges.load();
    const boxes = { media: [0, 0, 595, 842], crop: [0, 0, 595, 842] } as const;
    const resized = made(doc, PdfChange.setPageBoxes(page, null, boxes)!);
    expect(PdfLiveChanges.pageBoxes(doc).get(page)).toEqual(boxes);
    expect(PdfChange.setPageBoxes(page, PdfLiveChanges.pageEntry(doc, page), boxes)).toBeNull();
    expect(
      PdfChange.setPageBoxes(page, PdfLiveChanges.pageEntry(doc, page), {
        ...boxes,
        crop: [10, 10, 500, 800],
      }),
    ).toEqual({ root: 'pages', id: page, set: { crop: [10, 10, 500, 800] }, unset: [] });
    made(doc, PdfChange.resetPageBoxes(page, PdfLiveChanges.pageEntry(doc, page))!);
    expect(PdfLiveChanges.pageBoxes(doc).size).toBe(0);
    made(doc, PdfChange.setPageBoxes(page, PdfLiveChanges.pageEntry(doc, page), boxes)!);
    made(doc, resized!);
    expect(PdfLiveChanges.pageEntry(doc, page)).toBeNull();
  });

  it('reads a box that is none as the file’s own', () => {
    const doc = PdfLiveChanges.load();
    made(doc, { root: 'pages', id: page, put: { crop: [0, 0, 1, 1], bleed: 'wide' } });
    expect(PdfLiveChanges.pageBoxes(doc).size).toBe(0);
    expect(PdfLiveChanges.rewrites(doc)).toBe(false);
  });

  it('turns a page, and is taken back to the turn it had', () => {
    const doc = PdfLiveChanges.load();
    const first = made(doc, PdfChange.turnPage(page, null, 90)!);
    const second = made(doc, PdfChange.turnPage(page, PdfLiveChanges.pageEntry(doc, page), 180)!);
    expect([...PdfLiveChanges.pageTurns(doc)]).toEqual([[page, 180]]);
    made(doc, second!);
    expect([...PdfLiveChanges.pageTurns(doc)]).toEqual([[page, 90]]);
    made(doc, first!);
    expect(PdfLiveChanges.pageTurns(doc).size).toBe(0);
  });

  // editing-text.md "Together": a box's edit is its whole value, put under its first fragment's name.
  it('puts a text box’s edit whole, puts it again, and each is taken back to what was there', () => {
    const doc = PdfLiveChanges.load();
    const typed = (words: string) => TextBoxEntry.of([[2], [4]], [{ text: words, look: 2 }]);
    const first = made(doc, PdfChange.editTextBox(page, typed('Hello')));
    const second = made(doc, PdfChange.editTextBox(page, typed('Hello there')));
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([
      { page, object: 'o:2', edit: typed('Hello there') },
    ]);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(false);
    made(doc, second!);
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([
      { page, object: 'o:2', edit: typed('Hello') },
    ]);
    made(doc, first!);
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    made(doc, PdfChange.editTextBox(page, typed('Gone')));
    const cleared = made(doc, PdfChange.clearTextBox(page, 'o:2'));
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
    made(doc, cleared!);
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([
      { page, object: 'o:2', edit: typed('Gone') },
    ]);
  });

  // live-editing-and-storage.md "The layout": an added text box is put whole under its own fresh name, and taken
  // back by removing it.
  it('puts an added text box under its own name, and takes it back', () => {
    const doc = PdfLiveChanges.load();
    const added = AddedTextBox.of({ at: { x: 72, y: 700 }, width: 200, size: 12, font: 'Arimo' }, [
      { text: 'New', look: ADDED_LOOK },
    ]);
    const put = made(doc, PdfChange.addTextBox(page, 'n:box1', added));
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([{ page, object: 'n:box1', edit: added }]);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    made(doc, put!);
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
    // An added box's entry under a stored object's name is no edit, and an edit under an added name none either.
    doc.getMap('objects').set('p:3/o:9', new Y.Map(Object.entries(added)));
    doc
      .getMap('objects')
      .set('p:3/n:x', new Y.Map(Object.entries(TextBoxEntry.of([[2]], [{ text: 'a', look: 2 }]))));
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
  });

  // saving.md "Addition or rewrite": a page turned and a text box edited each make a bake a rewrite.
  it('says a bake of a turned page or an edited box rewrites the stored file, and of a mark does not', () => {
    const doc = PdfLiveChanges.load();
    made(doc, PdfChange.addMark(highlight('m')));
    expect(PdfLiveChanges.rewrites(doc)).toBe(false);
    const turned = made(doc, PdfChange.turnPage(page, null, 90)!);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    made(doc, turned!);
    made(doc, PdfChange.editTextBox(page, TextBoxEntry.of([[2]], [{ text: 'Hi', look: 2 }])));
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
  });

  it('holds two people’s first edits of one page apart', () => {
    const ada = PdfLiveChanges.load();
    const grace = PdfLiveChanges.load();
    made(ada, PdfChange.editTextBox(page, TextBoxEntry.of([[2]], [{ text: 'Ada', look: 2 }])));
    made(grace, PdfChange.editTextBox(page, TextBoxEntry.of([[7]], [{ text: 'Grace', look: 7 }])));
    Y.applyUpdate(ada, PdfLiveChanges.encode(grace));
    Y.applyUpdate(grace, PdfLiveChanges.encode(ada));
    for (const doc of [ada, grace])
      expect(PdfLiveChanges.textBoxEdits(doc).map(({ edit }) => edit.runs[0]!.text)).toEqual([
        'Ada',
        'Grace',
      ]);
  });

  it('reads an object’s entry that is no edit, or under no key, as nothing', () => {
    const doc = PdfLiveChanges.load();
    const objects = doc.getMap<Y.Map<unknown>>('objects');
    const entry = (values: Record<string, unknown>) => {
      const map = new Y.Map<unknown>();
      for (const [key, value] of Object.entries(values)) map.set(key, value);
      return map;
    };
    objects.set('p:3/o:1', entry({ kind: 'text', lines: [['o:2']], runs: [] }));
    objects.set('not a key', entry({ kind: 'text', lines: [['o:2']], runs: [] }));
    objects.set('p:3/o:9', entry({ kind: 'text', lines: 'o:9', runs: [] }));
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
  });

  it('has nothing to take back where it changes nothing', () => {
    const doc = PdfLiveChanges.load();
    expect(PdfChange.inverse(doc, PdfChange.removeMark('absent'))).toBeNull();
    expect(PdfChange.inverse(doc, PdfChange.changeMark('absent', { opacity: 0.5 }))).toBeNull();
    expect(PdfChange.apply(doc, PdfChange.removeMark('absent'))).toBeNull();
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('takes a set back by unsetting what the entry did not hold', () => {
    const doc = PdfLiveChanges.load();
    made(doc, PdfChange.turnPage(page, null, 90)!);
    const change: PdfChange = {
      root: 'pages',
      id: page,
      set: { label: 'iv' },
      unset: ['rotation'],
    };
    const back = made(doc, change);
    expect(back).toEqual({ root: 'pages', id: page, set: { rotation: 90 }, unset: ['label'] });
    expect(PdfLiveChanges.pageTurns(doc).size).toBe(0);
    made(doc, back!);
    expect([...PdfLiveChanges.pageTurns(doc)]).toEqual([[page, 90]]);
  });

  it('is refused whole where it sets properties of an entry that is not there', () => {
    const doc = PdfLiveChanges.load();
    expect(PdfChange.apply(doc, PdfChange.changeMark('absent', { opacity: 0.5 }))).toBe(
      'pdf_change_target_missing',
    );
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('is made under the origin given, so one person’s undo tells it from another’s', () => {
    const doc = PdfLiveChanges.load();
    const origins: unknown[] = [];
    doc.on('afterTransaction', (transaction) => origins.push(transaction.origin));
    PdfChange.apply(doc, PdfChange.addMark(highlight('m1')), 'ada');
    expect(origins).toEqual(['ada']);
  });

  it('merges with another person’s change to the same mark, property by property', () => {
    const ada = PdfLiveChanges.load();
    made(ada, PdfChange.addMark(highlight('m1')));
    const grace = PdfLiveChanges.load([PdfLiveChanges.encode(ada)]);
    made(ada, PdfChange.changeMark('m1', { colour: '#bfe3ff' }));
    made(grace, PdfChange.changeMark('m1', { opacity: 0.5 }));
    Y.applyUpdate(ada, PdfLiveChanges.encode(grace));
    Y.applyUpdate(grace, PdfLiveChanges.encode(ada));
    expect(PdfLiveChanges.marks(ada)).toEqual([
      { ...highlight('m1'), colour: '#bfe3ff', opacity: 0.5 },
    ]);
    expect(PdfLiveChanges.marks(grace)).toEqual(PdfLiveChanges.marks(ada));
  });
});

describe('a changeset', () => {
  it('makes several changes as one step, and is taken back by one', () => {
    const doc = PdfLiveChanges.load();
    let steps = 0;
    doc.on('afterTransaction', () => (steps += 1));
    const result = PdfChangeset.apply(doc, [
      PdfChange.addMark(highlight('m1')),
      PdfChange.changeMark('m1', { opacity: 0.5 }),
      PdfChange.fill(filled('Delft')),
      PdfChange.removeFromFile('o:13', 'mark'),
      PdfChange.removeMark('absent'),
    ]);
    if (!result.ok) throw new Error(result.refusal);
    expect(steps).toBe(1);
    expect(state(doc)).toEqual({
      marks: [{ ...highlight('m1'), opacity: 0.5 }],
      fieldValues: [filled('Delft')],
      removed: [['o:13', 'mark']],
      turns: [],
    });
    // A change that changed nothing has nothing to take back.
    expect(result.back).toHaveLength(4);
    const reverted = PdfChangeset.apply(doc, result.back);
    expect(reverted.ok).toBe(true);
    expect(steps).toBe(2);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('is made again by taking back what took it back', () => {
    const doc = PdfLiveChanges.load();
    const first = PdfChangeset.apply(doc, [
      PdfChange.addMark(highlight('m1')),
      PdfChange.fill(filled('Delft')),
    ]);
    if (!first.ok) throw new Error(first.refusal);
    const after = state(doc);
    const reverted = PdfChangeset.apply(doc, first.back);
    if (!reverted.ok) throw new Error(reverted.refusal);
    expect(PdfChangeset.apply(doc, reverted.back).ok).toBe(true);
    expect(state(doc)).toEqual(after);
  });

  it('writes nothing where one change is refused, and says which', () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.fill(filled('Delft')));
    const before = state(doc);
    const result = PdfChangeset.apply(doc, [
      PdfChange.addMark(highlight('m1')),
      PdfChange.fill(filled('Leiden')),
      PdfChange.changeMark('absent', { opacity: 0.5 }),
      PdfChange.addMark(highlight('m2')),
    ]);
    expect(result).toEqual({ ok: false, refusal: 'pdf_change_target_missing', at: 2 });
    expect(state(doc)).toEqual(before);
  });

  it('refuses a mark past the most a PDF document holds, and replaces one already there at the limit', () => {
    const doc = PdfLiveChanges.load();
    const marks = doc.getMap('marks');
    doc.transact(() => {
      for (let n = 0; n < PDF_MAX_MARKS; n += 1) marks.set(`filler-${n}`, new Y.Map());
    });
    expect(PdfChange.apply(doc, PdfChange.addMark(highlight('one-more')))).toBe(
      'pdf_too_many_marks',
    );
    expect(PdfChangeset.apply(doc, [PdfChange.addMark(highlight('one-more'))])).toEqual({
      ok: false,
      refusal: 'pdf_too_many_marks',
      at: 0,
    });
    expect(PdfChange.apply(doc, PdfChange.addMark(highlight('filler-0')))).toBeNull();
  });
});

describe('what the live changes hold', () => {
  it('leaves out a field value, a deletion or a turn that is not one', () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [
      { root: 'fieldValues', id: 'broken', put: { field: 'broken', value: 7 } },
      { root: 'removed', id: 'o:1', put: { kind: 'page' } },
      { root: 'pages', id: 'p:3', put: { rotation: 45 } },
      { root: 'pages', id: 'not a page', put: { rotation: 90 } },
    ]);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([]);
    expect(PdfLiveChanges.removed(doc).size).toBe(0);
    expect(PdfLiveChanges.pageTurns(doc).size).toBe(0);
  });

  it('lists field values by field name', () => {
    const doc = PdfLiveChanges.load();
    for (const field of ['b', 'c', 'a', 'b'])
      PdfChange.apply(doc, PdfChange.fill({ ...filled('x'), field }));
    expect(PdfLiveChanges.fieldValues(doc).map((value) => value.field)).toEqual(['a', 'b', 'c']);
  });
});

// marks.md "Changing a mark": Lock. A locked mark is not moved, changed or deleted until unlocked; its lock alone
// changes, refused whole otherwise, nothing written.
describe('a locked mark', () => {
  const locked = () => {
    const doc = PdfLiveChanges.load();
    made(doc, PdfChange.addMark({ ...highlight('m1'), locked: true }));
    return doc;
  };

  it('refuses a change to anything but its lock, and its deletion, writing nothing', () => {
    const doc = locked();
    const before = state(doc);
    expect(PdfChange.apply(doc, PdfChange.changeMark('m1', { colour: '#000000' }))).toBe(
      'pdf_mark_locked',
    );
    expect(PdfChange.apply(doc, PdfChange.removeMark('m1'))).toBe('pdf_mark_locked');
    expect(
      PdfChangeset.apply(doc, [
        PdfChange.addMark(highlight('m2')),
        PdfChange.changeMark('m1', { opacity: 0.5 }),
      ]),
    ).toEqual({ ok: false, refusal: 'pdf_mark_locked', at: 1 });
    expect(state(doc)).toEqual(before);
  });

  it('is unlocked by unsetting its lock with its time of change, then changes again', () => {
    const doc = locked();
    expect(
      PdfChange.apply(doc, {
        root: 'marks',
        id: 'm1',
        set: { modifiedAt: 5 },
        unset: ['locked'],
      }),
    ).toBeNull();
    expect(PdfLiveChanges.mark(doc, 'm1')).not.toHaveProperty('locked');
    expect(PdfChange.apply(doc, PdfChange.changeMark('m1', { colour: '#000000' }))).toBeNull();
    expect(PdfChange.apply(doc, PdfChange.changeMark('m1', { locked: true }))).toBeNull();
    expect(PdfLiveChanges.mark(doc, 'm1')).toMatchObject({ locked: true });
  });
});

// live-editing-and-storage.md "The layout": a text box grouped by hand, under its first fragment's name in `boxes`.
describe('a text box grouped by hand', () => {
  it('is put under its first fragment, read back by page, and taken back as one step', () => {
    const doc = PdfLiveChanges.load();
    const split = PdfChangeset.apply(doc, [
      PdfChange.groupTextBox(page, [[1], [2]]),
      PdfChange.groupTextBox(page, [[3, 4]]),
    ]);
    expect(doc.getMap('boxes').has(`${page}/o:1`)).toBe(true);
    expect(PdfLiveChanges.textBoxGroups(doc)).toEqual([
      { page, lines: [[1], [2]] },
      { page, lines: [[3, 4]] },
    ]);
    // Grouping changes no file: nothing is baked for it, and nothing is rewritten.
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(PdfLiveChanges.rewrites(doc)).toBe(false);
    expect(split.ok).toBe(true);
    if (split.ok) PdfChangeset.apply(doc, split.back);
    expect(PdfLiveChanges.textBoxGroups(doc)).toEqual([]);
  });

  it('is taken away by its first fragment', () => {
    const doc = PdfLiveChanges.load();
    made(doc, PdfChange.groupTextBox(page, [[3, 4]]));
    made(doc, PdfChange.ungroupTextBox(page, 3));
    expect(PdfLiveChanges.textBoxGroups(doc)).toEqual([]);
  });

  it('reads an entry that is no grouping, or under another key, as nothing', () => {
    const doc = PdfLiveChanges.load();
    const boxes = doc.getMap<unknown>('boxes');
    boxes.set(`${page}/o:5`, new Y.Map([['lines', [['o:6']]]]));
    boxes.set(`${page}/o:7`, new Y.Map([['lines', [['o:7', 'o:7']]]]));
    boxes.set(`${page}/o:8`, new Y.Map([['lines', []]]));
    boxes.set('nowhere', new Y.Map([['lines', [['o:1']]]]));
    boxes.set(`${page}/o:9`, 'o:9');
    expect(PdfLiveChanges.textBoxGroups(doc)).toEqual([]);
  });

  it('is never refused by a certification: it changes no file', () => {
    const doc = PdfLiveChanges.load();
    PdfCertifiedChanges.hold(doc, 'no-changes');
    expect(PdfChange.apply(doc, PdfChange.groupTextBox(page, [[1]]))).toBeNull();
  });
});

describe('a page label range', () => {
  const roman = { style: 'i', prefix: '', start: 1 } as const;

  it('is set on a page, beside its other properties, and read back', () => {
    const doc = new Y.Doc();
    made(doc, PdfChange.turnPage(page, null, 90)!);
    made(doc, PdfChange.labelPage(page, PdfLiveChanges.pageEntry(doc, page), roman)!);
    expect(PdfLiveChanges.pageLabels(doc)).toEqual(new Map([[page, roman]]));
    expect(PdfLiveChanges.pageTurns(doc).get(page)).toBe(90);
  });

  it('takes the file range away, puts it back, and changes nothing where it says the same', () => {
    const doc = new Y.Doc();
    made(doc, PdfChange.labelPage(page, null, false)!);
    expect(PdfLiveChanges.pageLabels(doc).get(page)).toBe(false);
    expect(PdfChange.labelPage(page, PdfLiveChanges.pageEntry(doc, page), false)).toBeNull();
    made(doc, PdfChange.labelPage(page, PdfLiveChanges.pageEntry(doc, page), null)!);
    expect(PdfLiveChanges.pageLabels(doc).size).toBe(0);
    expect(PdfChange.labelPage(page, PdfLiveChanges.pageEntry(doc, page), null)).toBeNull();
  });

  it('is read as none where the entry holds no range', () => {
    const doc = new Y.Doc();
    made(doc, { root: 'pages', id: page, put: { label: { style: 'v', prefix: '', start: 1 } } });
    expect(PdfLiveChanges.pageLabels(doc).size).toBe(0);
  });

  it('is a page change a certification refuses', () => {
    const doc = new Y.Doc();
    PdfCertifiedChanges.hold(doc, 'fields');
    expect(PdfChange.apply(doc, PdfChange.labelPage(page, null, roman)!)).toBe('pdf_certified');
  });
});
