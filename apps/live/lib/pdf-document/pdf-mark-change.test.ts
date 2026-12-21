// docs/specs/035-pdf-documents/marks.md "Changing a mark": a drag or an arrow key moves every selected mark, held on
// its page; Delete deletes them; each one step, made under the person's own origin; "Telemetry and observability":
// each kind's name.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { MARK_KINDS, Mark, PageName, PdfLiveChanges, type Quad } from '@livedoc/pdf-documents';
import {
  deleteMarks,
  groupMarks,
  lockMarks,
  MARK_KIND_LABELS,
  MARK_KIND_NAMES,
  markControlName,
  markReadName,
  PDF_MARK_NAME_WORDS_MAX_CHARS,
  moveMarks,
  reshapeMark,
  ungroupMarks,
} from './pdf-mark-change';
import { PdfLockedRefusals } from './pdf-locked-refusals';
import { SHAPE_NAMES } from './pdf-shape';
import { TEXT_MARK_NAMES } from './pdf-text-mark';
import { TYPED_NAMES } from './pdf-typed';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

const page = PageName.ofObject(4);
const T = 1_795_000_000_000;
const BASE = { page, colour: '#ff0000', opacity: 1, author: 'Ada', createdAt: T };
const QUAD: Quad = [100, 716, 200, 716, 100, 700, 200, 700];

function withMarks() {
  const doc = PdfLiveChanges.load();
  const line = Mark.line('line', { ...BASE, id: 'l', line: [10, 10, 50, 60], width: 2 })!;
  const stamp = Mark.stamp({
    ...BASE,
    id: 's',
    rect: [10, 700, 110, 740],
    stamp: 'approved',
    lines: ['APPROVED'],
  })!;
  const highlight = Mark.highlight({ ...BASE, id: 'h', quads: [QUAD], text: 'x' })!;
  for (const mark of [line, stamp, highlight]) PdfLiveChanges.addMark(doc, mark);
  const origins: unknown[] = [];
  doc.on('afterTransaction', (transaction: Y.Transaction) => origins.push(transaction.origin));
  return { doc, line, stamp, highlight, origins };
}

describe('MARK_KIND_NAMES', () => {
  it('names every kind as its tool and its making do', () => {
    expect(Object.keys(MARK_KIND_NAMES).sort()).toEqual([...MARK_KINDS].sort());
    expect(MARK_KIND_NAMES).toMatchObject({
      ...TEXT_MARK_NAMES,
      ...SHAPE_NAMES,
      ...TYPED_NAMES,
      drawing: 'Drawing',
      stamp: 'Stamp',
    });
  });
});

// marks.md "Keyboard and accessibility": each mark's control is named for its kind and author.
describe('markControlName', () => {
  it('names a mark by its kind and who made it', () => {
    expect(Object.keys(MARK_KIND_LABELS).sort()).toEqual([...MARK_KINDS].sort());
    expect(markControlName({ kind: 'squiggly', author: 'Ada Lovelace' })).toBe(
      'Squiggly underline by Ada Lovelace',
    );
    expect(markControlName({ kind: 'stamp', author: '  ' })).toBe('Stamp');
  });
});

describe('moveMarks', () => {
  it('moves each movable mark whole as one step under the person’s origin', () => {
    const { doc, line, stamp, origins } = withMarks();
    expect(moveMarks(doc, ['l', 's'], { x: 5, y: -5 }, T + 9)).toBe(2);
    expect(PdfLiveChanges.mark(doc, 'l')).toEqual({
      ...line,
      line: [15, 5, 55, 55],
      modifiedAt: T + 9,
    });
    expect(PdfLiveChanges.mark(doc, 's')).toEqual({
      ...stamp,
      rect: [15, 695, 115, 735],
      modifiedAt: T + 9,
    });
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('moves no text mark and no mark that is gone, and changes nothing for no offset', () => {
    const { doc, highlight, origins } = withMarks();
    expect(moveMarks(doc, ['h', 'gone'], { x: 5, y: 5 }, T + 9)).toBe(0);
    expect(PdfLiveChanges.mark(doc, 'h')).toEqual(highlight);
    expect(moveMarks(doc, ['l'], { x: 0, y: 0 }, T + 9)).toBe(0);
    expect(origins).toEqual([]);
  });
});

describe('reshapeMark', () => {
  it('gives a mark new geometry as one step under the person’s origin, answering its kind', () => {
    const { doc, line, origins } = withMarks();
    expect(reshapeMark(doc, 'l', { line: [0, 0, 9, 9] }, T + 9)).toBe('line');
    expect(PdfLiveChanges.mark(doc, 'l')).toEqual({
      ...line,
      line: [0, 0, 9, 9],
      modifiedAt: T + 9,
    });
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('changes nothing for a mark that is gone', () => {
    const { doc, origins } = withMarks();
    expect(reshapeMark(doc, 'gone', { line: [0, 0, 9, 9] }, T + 9)).toBeNull();
    expect(origins).toEqual([]);
  });
});

describe('deleteMarks', () => {
  it('deletes every mark named as one step, answering the kinds deleted', () => {
    const { doc, origins } = withMarks();
    expect(deleteMarks(doc, ['l', 'h', 'gone'])).toEqual(['line', 'highlight']);
    expect(PdfLiveChanges.marks(doc).map((mark) => mark.id)).toEqual(['s']);
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('changes nothing where no mark named is there', () => {
    const { doc, origins } = withMarks();
    expect(deleteMarks(doc, ['gone'])).toEqual([]);
    expect(origins).toEqual([]);
  });
});

// marks.md "Changing a mark": marks the file arrived with behave the same; changing one takes it as LiveDoc's, in one
// step, under its own id, and names the file's own gone; deleting one names it gone.
// marks.md "Changing a mark": Group gives the marks one new group, Ungroup takes them out; each one step.
describe('groupMarks and ungroupMarks', () => {
  it('gives every mark named the group, as one step of the person’s, and answers how many', () => {
    const { doc, origins } = withMarks();
    origins.length = 0;
    expect(groupMarks(doc, ['l', 's', 'gone'], 'g-1', T + 1)).toBe(2);
    expect(PdfLiveChanges.mark(doc, 'l')).toMatchObject({ group: 'g-1', modifiedAt: T + 1 });
    expect(PdfLiveChanges.mark(doc, 's')).toMatchObject({ group: 'g-1' });
    expect(PdfLiveChanges.mark(doc, 'h')).not.toHaveProperty('group');
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('takes every mark named out of its group, leaving one with none as it is', () => {
    const { doc, origins } = withMarks();
    groupMarks(doc, ['l', 's'], 'g-1', T + 1);
    origins.length = 0;
    expect(ungroupMarks(doc, ['l', 's', 'h'], T + 2)).toBe(2);
    expect(PdfLiveChanges.mark(doc, 'l')).not.toHaveProperty('group');
    expect(PdfLiveChanges.mark(doc, 's')).toMatchObject({ modifiedAt: T + 2 });
    expect(PdfLiveChanges.mark(doc, 'h')).toMatchObject({ modifiedAt: T });
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
    expect(ungroupMarks(doc, ['h'], T + 3)).toBe(0);
  });
});

describe('a mark the file arrived with', () => {
  const theirs = Mark.shape('rectangle', {
    ...BASE,
    id: 'o:12',
    rect: [100, 100, 200, 160],
    width: 2,
  })!;
  const fileOwn = new Map([[theirs.id, theirs]]);
  const gone = (doc: Y.Doc) => [...PdfLiveChanges.removed(doc)];

  it('is moved as LiveDoc’s own, under its own id, the file’s own named gone, in one step', () => {
    const { doc, origins } = withMarks();
    origins.length = 0;
    expect(moveMarks(doc, ['o:12', 'l'], { x: 10, y: 5 }, T + 1, fileOwn)).toBe(2);
    expect(PdfLiveChanges.mark(doc, 'o:12')).toEqual({
      ...theirs,
      rect: [110, 105, 210, 165],
      modifiedAt: T + 1,
    });
    expect(gone(doc)).toEqual([['o:12', 'mark']]);
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('is resized as LiveDoc’s own once, and changed again as LiveDoc’s from then on', () => {
    const { doc } = withMarks();
    expect(reshapeMark(doc, 'o:12', { rect: [100, 100, 300, 160] }, T + 1, fileOwn)).toBe(
      'rectangle',
    );
    expect(moveMarks(doc, ['o:12'], { x: 0, y: 10 }, T + 2, fileOwn)).toBe(1);
    expect(PdfLiveChanges.mark(doc, 'o:12')).toMatchObject({ rect: [100, 110, 300, 170] });
    expect(gone(doc)).toEqual([['o:12', 'mark']]);
  });

  it('is deleted by naming it gone, and a mark taken as LiveDoc’s by deleting it, the file’s own still gone', () => {
    const { doc } = withMarks();
    expect(deleteMarks(doc, ['o:12', 'h'], fileOwn)).toEqual(['rectangle', 'highlight']);
    expect(gone(doc)).toEqual([['o:12', 'mark']]);
    expect(PdfLiveChanges.mark(doc, 'o:12')).toBeNull();

    const other = withMarks().doc;
    moveMarks(other, ['o:12'], { x: 1, y: 1 }, T + 1, fileOwn);
    expect(deleteMarks(other, ['o:12'], fileOwn)).toEqual(['rectangle']);
    expect(PdfLiveChanges.mark(other, 'o:12')).toBeNull();
    expect(gone(other)).toEqual([['o:12', 'mark']]);
  });

  it('is grouped and ungrouped as LiveDoc’s own, the file’s own named gone', () => {
    const { doc } = withMarks();
    expect(groupMarks(doc, ['o:12', 'l'], 'g-1', T + 1, fileOwn)).toBe(2);
    expect(PdfLiveChanges.mark(doc, 'o:12')).toMatchObject({ group: 'g-1' });
    expect(gone(doc)).toEqual([['o:12', 'mark']]);
    const grouped = new Map([[theirs.id, { ...theirs, group: 'o:12' }]]);
    const other = withMarks().doc;
    expect(ungroupMarks(other, ['o:12'], T + 1, grouped)).toBe(1);
    expect(PdfLiveChanges.mark(other, 'o:12')).not.toHaveProperty('group');
  });

  it('is left the file’s own where nothing changes it', () => {
    const { doc } = withMarks();
    expect(moveMarks(doc, ['o:12'], { x: 0, y: 0 }, T + 1, fileOwn)).toBe(0);
    expect(moveMarks(doc, ['o:99'], { x: 4, y: 0 }, T + 1, fileOwn)).toBe(0);
    expect(reshapeMark(doc, 'o:99', { rect: [1, 1, 2, 2] }, T + 1, fileOwn)).toBeNull();
    expect(gone(doc)).toEqual([]);
    expect(PdfLiveChanges.mark(doc, 'o:12')).toBeNull();
  });
});

// marks.md "Changing a mark": Lock. Format > Lock locks the chosen marks, or unlocks them where all are, one step; a
// locked mark is not moved, changed or deleted, the refusal said once whatever the way.
describe('lockMarks', () => {
  it('locks the marks, then unlocks them where every one is locked, each one change of the person', () => {
    const { doc, origins } = withMarks();
    expect(lockMarks(doc, ['l', 's'], T + 1)).toEqual({ count: 2, locked: true });
    expect(PdfLiveChanges.mark(doc, 'l')).toMatchObject({ locked: true, modifiedAt: T + 1 });
    expect(lockMarks(doc, ['l', 'h'], T + 2)).toEqual({ count: 2, locked: true });
    expect(lockMarks(doc, ['l', 'h'], T + 3)).toEqual({ count: 2, locked: false });
    expect(PdfLiveChanges.mark(doc, 'l')).not.toHaveProperty('locked');
    expect(PdfLiveChanges.mark(doc, 's')).toMatchObject({ locked: true });
    expect(origins).toEqual([PDF_LOCAL_ORIGIN, PDF_LOCAL_ORIGIN, PDF_LOCAL_ORIGIN]);
    expect(lockMarks(doc, ['gone'], T)).toBeNull();
  });

  it('takes a file’s own mark as LiveDoc’s to lock it', () => {
    const doc = PdfLiveChanges.load();
    const theirs = Mark.line('line', { ...BASE, id: 'f', line: [1, 1, 9, 9], width: 1 })!;
    expect(lockMarks(doc, ['f'], T + 1, new Map([['f', theirs]]))).toEqual({
      count: 1,
      locked: true,
    });
    expect(PdfLiveChanges.mark(doc, 'f')).toMatchObject({ locked: true });
    expect(PdfLiveChanges.removed(doc).get('f')).toBe('mark');
  });

  it('refuses moving or deleting a locked mark, whole, and says so once a time', () => {
    const { doc } = withMarks();
    let said = 0;
    const stop = PdfLockedRefusals.on(doc, () => (said += 1));
    lockMarks(doc, ['l'], T + 1);
    expect(moveMarks(doc, ['l', 's'], { x: 5, y: 5 }, T + 2)).toBe(0);
    expect(PdfLiveChanges.mark(doc, 's')).toMatchObject({ rect: [10, 700, 110, 740] });
    expect(deleteMarks(doc, ['l'])).toEqual([]);
    const theirs = {
      ...Mark.line('line', { ...BASE, id: 'f', line: [1, 1, 9, 9], width: 1 })!,
      locked: true as const,
    };
    expect(deleteMarks(doc, ['f'], new Map([['f', theirs]]))).toEqual([]);
    expect(PdfLiveChanges.removed(doc).has('f')).toBe(false);
    expect(said).toBe(3);
    stop();
  });
});

// accessibility.md "The accessible tree": a mark reads its kind and author, its words, a Note its thread's first
// comment, and how many replies its open thread has.
describe('markReadName', () => {
  const highlight = Mark.highlight({
    ...BASE,
    id: 'h',
    quads: [QUAD],
    text: 'the  latest\nfigure',
  })!;
  const stamp = { ...BASE, id: 's', kind: 'stamp', lines: ['APPROVED', 'Ada'] } as unknown as Mark;
  const typed = { ...BASE, id: 't', kind: 'text', words: 'Sign here' } as unknown as Mark;
  const note = { ...BASE, id: 'n', kind: 'note' } as unknown as Mark;
  const line = { ...BASE, id: 'l', kind: 'line' } as unknown as Mark;

  it('reads a mark’s words after its kind and author', () => {
    expect(markReadName(highlight)).toBe('Highlight by Ada: “the latest figure”');
    expect(markReadName(stamp)).toBe('Stamp by Ada: “APPROVED Ada”');
    expect(markReadName(typed)).toBe('Text by Ada: “Sign here”');
    expect(markReadName(line)).toBe(markControlName(line));
  });

  it('reads a Note by its thread’s first comment, and counts the replies', () => {
    expect(markReadName(note, [{ text: 'Check the date' }])).toBe('Note by Ada: “Check the date”');
    expect(markReadName(note)).toBe('Note by Ada');
    expect(markReadName(highlight, [{ text: 'a' }, { text: 'b' }])).toBe(
      'Highlight by Ada: “the latest figure”, 1 reply',
    );
    expect(markReadName(line, [{ text: 'a' }, { text: 'b' }, { text: 'c' }])).toBe(
      `${markControlName(line)}, 2 replies`,
    );
  });

  it('cuts long words with an ellipsis', () => {
    const long = { ...BASE, id: 't', kind: 'text', words: 'w'.repeat(200) } as unknown as Mark;
    const name = markReadName(long);
    expect(name.endsWith('…”')).toBe(true);
    expect(name.length).toBeLessThan(PDF_MARK_NAME_WORDS_MAX_CHARS + 20);
  });
});
