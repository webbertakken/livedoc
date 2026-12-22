// @vitest-environment jsdom
// docs/specs/035-pdf-documents/marks.md "Changing a mark": Properties reads a mark's kind, author, subject, dates and
// look; its subject changed is one change, its kind's name or nothing taking it back to none; "Make this look the
// default" gives its kind's tool its look, never a stamp's.
import { afterEach, describe, expect, it } from 'vitest';
import { standardColours } from '@livedoc/document';
import { Mark, PageName, PDF_MARK_SUBJECT_MAX_CHARS, PdfLiveChanges } from '@livedoc/pdf-documents';
import { markLooks, resetMarkLooks } from './pdf-mark-looks';
import {
  angleOnPage,
  angleShown,
  angleTyped,
  changeGlyph,
  changeSubject,
  defaultLook,
  historyLines,
  mayDefaultLook,
  propertyRows,
  subjectShown,
} from './pdf-mark-properties';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';
import { stampWhen } from './pdf-stamp';

const T = new Date(2026, 10, 21, 14, 2).getTime();
// A standard colour, named as the colour picker names it, and one that is none.
const BLUE = standardColours('strong', 'light').find((colour) => colour.name === 'blue')!;
const OTHER = '#123456';
const BASE = {
  page: PageName.ofObject(3),
  colour: BLUE.hex.toLowerCase(),
  opacity: 0.5,
  author: 'Ada Lovelace',
  createdAt: T,
};
const box = Mark.shape('rectangle', {
  ...BASE,
  id: 'r',
  rect: [0, 0, 9, 9],
  width: 4,
  lineStyle: 'dashed',
  fill: OTHER,
})!;
const highlight = Mark.highlight({
  ...BASE,
  id: 'h',
  quads: [[0, 9, 9, 9, 0, 0, 9, 0]],
  text: 'Lease',
})!;
const stamp = Mark.stamp({
  ...BASE,
  id: 's',
  stamp: 'approved',
  rect: [0, 0, 90, 30],
  lines: ['APPROVED'],
})!;

afterEach(() => {
  localStorage.clear();
  resetMarkLooks();
});

describe('propertyRows', () => {
  it('reads a shape’s kind and author, then its dates and whole look', () => {
    expect(propertyRows(box)).toEqual({
      before: [
        { label: 'Kind', value: 'Rectangle' },
        { label: 'Author', value: 'Ada Lovelace' },
      ],
      after: [
        { label: 'Made', value: '21 Nov 2026, 14:02' },
        { label: 'Changed', value: '21 Nov 2026, 14:02' },
        { label: 'Colour', value: BLUE.label },
        { label: 'Opacity', value: '50%' },
      ],
      last: [
        { label: 'Line width', value: '4 pt' },
        { label: 'Line style', value: 'Dashed' },
        { label: 'Fill', value: OTHER },
        { label: 'Locked', value: 'No' },
      ],
    });
  });

  it('reads a text mark’s words, and an unknown author', () => {
    const rows = propertyRows({ ...highlight, author: ' ' });
    expect(rows.before[1]).toEqual({ label: 'Author', value: 'Unknown' });
    expect(rows.after.map((row) => row.label)).toEqual(['Made', 'Changed', 'Colour', 'Opacity']);
    expect(rows.last).toEqual([
      { label: 'Words', value: 'Lease' },
      { label: 'Locked', value: 'No' },
    ]);
  });

  // marks.md "Changing a mark": Properties reads Locked.
  it('reads a locked mark as Locked', () => {
    expect(propertyRows({ ...highlight, locked: true }).last.at(-1)).toEqual({
      label: 'Locked',
      value: 'Yes',
    });
  });
});

// marks.md "Changing a mark": Rotate, Properties' Angle.
describe('the Angle', () => {
  it('shows a boxed mark’s angle as it stands, and none for a mark with no box to turn', () => {
    expect(angleShown(box, 0)).toBe('0');
    expect(angleShown({ ...box, turn: 37 }, 0)).toBe('37');
    expect(angleShown(highlight, 0)).toBeNull();
  });

  // marks.md "On a page the file turns": the Angle reads and takes angles as the page reads.
  it('shows the angle as a page the file turns reads it, and gives an angle back to the page', () => {
    expect(angleShown({ ...box, turn: 90 }, 90)).toBe('0');
    expect(angleShown(box, 90)).toBe('270');
    expect(angleShown({ ...box, turn: 135 }, 90)).toBe('45');
    expect(angleOnPage(0, 90)).toBe(90);
    expect(angleOnPage(270, 90)).toBe(0);
    expect(angleOnPage(30, 0)).toBe(30);
  });

  it('takes what is typed to the nearest 15° within 0 to 359, and refuses what is no number', () => {
    expect(angleTyped('37')).toBe(30);
    expect(angleTyped(' 50° ')).toBe(45);
    expect(angleTyped('-90')).toBe(270);
    expect(angleTyped('720')).toBe(0);
    expect(angleTyped('')).toBeNull();
    expect(angleTyped('tilt')).toBeNull();
  });
});

describe('changeSubject', () => {
  it('gives a mark its subject as one change, and its kind’s name or nothing takes it back', () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.addMark(doc, box);
    const origins: unknown[] = [];
    doc.on('update', (_update: Uint8Array, origin: unknown) => origins.push(origin));
    expect(subjectShown(box)).toBe('Rectangle');
    expect(changeSubject(doc, 'r', '  Check this  ', T + 1, new Map())).toEqual({ cleared: false });
    expect(PdfLiveChanges.mark(doc, 'r')).toMatchObject({
      subject: 'Check this',
      modifiedAt: T + 1,
    });
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
    expect(changeSubject(doc, 'r', 'Check this', T + 2, new Map())).toBeNull();
    expect(changeSubject(doc, 'r', 'Rectangle', T + 3, new Map())).toEqual({ cleared: true });
    expect(PdfLiveChanges.mark(doc, 'r')).not.toHaveProperty('subject');
    expect(changeSubject(doc, 'r', '', T + 4, new Map())).toBeNull();
  });

  it('cuts a subject to its most, takes a file’s own mark as LiveDoc’s, and does nothing for a mark gone', () => {
    const doc = PdfLiveChanges.load();
    const own = { ...box, id: 'o:7' };
    changeSubject(
      doc,
      'o:7',
      'x'.repeat(PDF_MARK_SUBJECT_MAX_CHARS + 5),
      T + 1,
      new Map([['o:7', own]]),
    );
    expect(PdfLiveChanges.mark(doc, 'o:7')?.subject).toHaveLength(PDF_MARK_SUBJECT_MAX_CHARS);
    expect(changeSubject(doc, 'gone', 'x', T, new Map())).toBeNull();
  });
});

describe('defaultLook', () => {
  it('gives a Line’s tool its last end, and a Text’s its font and size', () => {
    const line = Mark.line('line', {
      ...BASE,
      id: 'l',
      line: [0, 0, 10, 10],
      width: 2,
      lineEnd: 'diamond',
    })!;
    defaultLook(line);
    expect(markLooks().line).toMatchObject({ opacity: 0.5, lineEnd: 'diamond' });
    const text = Mark.text({
      ...BASE,
      id: 't',
      rect: [0, 0, 50, 20],
      words: 'Hi',
      size: 20,
      font: 'Lora',
    })!;
    defaultLook(text);
    expect(markLooks().text).toMatchObject({ font: 'Lora', size: 20 });
    defaultLook(Mark.text({ ...BASE, id: 'u', rect: [0, 0, 50, 20], words: 'Hi', size: 12 })!);
    expect(markLooks().text.font).toBeUndefined();
  });

  it('gives a shape’s tool its colour, width, line style and fill', () => {
    defaultLook(box);
    expect(markLooks().rectangle).toMatchObject({
      colour: BLUE.hex.toLowerCase(),
      width: 4,
      lineStyle: 'dashed',
      fill: OTHER,
    });
  });

  it('gives a text tool its colour and opacity alone, and is not offered for a stamp', () => {
    defaultLook(highlight);
    expect(markLooks().highlight.colour).toBe(BLUE.hex.toLowerCase());
    expect(markLooks().highlight.opacity).toBe(0.5);
    expect(markLooks().highlight.lineEnd).toBeUndefined();
    expect(mayDefaultLook(stamp)).toBe(false);
    expect(mayDefaultLook(box)).toBe(true);
  });
});

// marks.md "Changing a mark": a Note's glyph is one of the standard's, Comment held as none, changed as one change.
describe('changeGlyph', () => {
  const note = Mark.note({ ...BASE, id: 'n', rect: [0, 0, 20, 20] })!;

  it('gives a Note its glyph as one change, Comment taking it back to none', () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.addMark(doc, note);
    const origins: unknown[] = [];
    doc.on('update', (_update: Uint8Array, origin: unknown) => origins.push(origin));
    expect(changeGlyph(doc, 'n', 'help', T + 1, new Map())).toBe(true);
    expect(PdfLiveChanges.mark(doc, 'n')).toMatchObject({ glyph: 'help', modifiedAt: T + 1 });
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
    expect(changeGlyph(doc, 'n', 'help', T + 2, new Map())).toBe(false);
    expect(changeGlyph(doc, 'n', 'comment', T + 3, new Map())).toBe(true);
    expect(PdfLiveChanges.mark(doc, 'n')).not.toHaveProperty('glyph');
  });

  it('changes nothing of a mark that is no Note, or is gone', () => {
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.addMark(doc, box);
    expect(changeGlyph(doc, 'r', 'help', T, new Map())).toBe(false);
    expect(changeGlyph(doc, 'gone', 'help', T, new Map())).toBe(false);
  });
});

// marks.md "Changing a mark": Properties' History, each state its thread was given.
describe('historyLines', () => {
  it('reads each state, its giver and when, oldest first, a file’s giver said so', () => {
    expect(
      historyLines([
        { id: 'a', state: 'Accepted', at: 5, by: { name: 'Kim', fromFile: true } },
        { id: 'b', state: 'None', at: 6, by: { name: '', fromFile: true } },
        { id: 'c', state: 'Rejected', at: 7, by: { name: 'Ada', key: 'k' } },
      ]),
    ).toEqual([
      `Accepted · Kim (from the file) · ${stampWhen(5)}`,
      `None · From the file · ${stampWhen(6)}`,
      `Rejected · Ada · ${stampWhen(7)}`,
    ]);
    expect(historyLines([])).toEqual([]);
  });
});
