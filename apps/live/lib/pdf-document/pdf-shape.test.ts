// docs/specs/035-pdf-documents/marks.md "Making a mark": a Line or an Arrow from press to let-go; a Rectangle or an
// Ellipse the box a drag spans, ⇧ square or round; a press alone makes nothing (PDF_SHAPE_MIN_PT); a drag stops at the
// page's edge; the first looks; "Limits": PDF_MAX_MARKS; live-editing-and-storage.md "The layout".
import { describe, expect, it } from 'vitest';
import { standardColours, type BlobKey } from '@livedoc/document';
import {
  MarkTurn,
  PageName,
  PDF_MAX_MARKS,
  PDF_SHAPE_MIN_PT,
  PdfLiveChanges,
} from '@livedoc/pdf-documents';
import { addShape, dragShape, SHAPE_LOOK, SHAPE_WIDTH_PT, shapeOf } from './pdf-shape';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

const stored = { blob: 'ab'.repeat(32) as BlobKey, pages: 2 };
const page = PageName.ofObject(4);
const T = 1_795_000_000_000;
const by = (id: string) => ({ author: 'Ada', now: T, id, look: SHAPE_LOOK });
// The page as it shows on screen: 100 to 500 across, 50 to 650 down.
const box = { left: 100, top: 50, right: 500, bottom: 650 };

describe('the first look of a line or shape', () => {
  it('is the strong Red for light paper, 2 points wide, opaque', () => {
    const red = standardColours('strong', 'light').find((colour) => colour.name === 'red')!.hex;
    expect(SHAPE_LOOK).toEqual({ colour: red, opacity: 1 });
    expect(SHAPE_WIDTH_PT).toBe(2);
  });
});

describe('dragShape', () => {
  it('ends where the pointer is, on the page', () => {
    expect(dragShape('line', { x: 200, y: 100 }, { x: 300, y: 400 }, box, false)).toEqual({
      x: 300,
      y: 400,
    });
  });

  it('stops at the page’s edge when the pointer leaves it', () => {
    expect(dragShape('arrow', { x: 200, y: 100 }, { x: 900, y: -40 }, box, false)).toEqual({
      x: 500,
      y: 50,
    });
  });

  it('keeps a Rectangle or an Ellipse square with ⇧, its side the drag’s longer', () => {
    expect(dragShape('rectangle', { x: 200, y: 100 }, { x: 260, y: 140 }, box, true)).toEqual({
      x: 260,
      y: 160,
    });
    expect(dragShape('ellipse', { x: 200, y: 300 }, { x: 170, y: 200 }, box, true)).toEqual({
      x: 100,
      y: 200,
    });
  });

  it('keeps a square on the page, its side what room the page leaves', () => {
    expect(dragShape('rectangle', { x: 450, y: 100 }, { x: 600, y: 300 }, box, true)).toEqual({
      x: 500,
      y: 150,
    });
    expect(dragShape('rectangle', { x: 200, y: 100 }, { x: 200, y: 100 }, box, true)).toEqual({
      x: 200,
      y: 100,
    });
  });

  it('leaves a line as dragged with ⇧', () => {
    expect(dragShape('line', { x: 200, y: 100 }, { x: 260, y: 140 }, box, true)).toEqual({
      x: 260,
      y: 140,
    });
  });
});

describe('shapeOf', () => {
  it('is a Line or an Arrow from the press to the let-go', () => {
    expect(shapeOf('arrow', { x: 300, y: 500 }, { x: 100, y: 400 }, 2)).toEqual({
      kind: 'arrow',
      line: [300, 500, 100, 400],
      width: 2,
    });
  });

  it('is a Rectangle or an Ellipse along the box the two points span, whichever way the drag went', () => {
    expect(shapeOf('ellipse', { x: 300, y: 500 }, { x: 100, y: 600 }, 3)).toEqual({
      kind: 'ellipse',
      rect: [100, 500, 300, 600],
      width: 3,
    });
  });

  it('is nothing for a press: a box under PDF_SHAPE_MIN_PT both ways, or a line shorter', () => {
    const near = PDF_SHAPE_MIN_PT * 0.6;
    expect(shapeOf('rectangle', { x: 10, y: 10 }, { x: 10 + near, y: 10 + near }, 2)).toBeNull();
    expect(shapeOf('line', { x: 10, y: 10 }, { x: 10 + near, y: 10 + near }, 2)).toBeNull();
    // A flat box is still a mark: it spans the page one way.
    expect(shapeOf('rectangle', { x: 10, y: 10 }, { x: 40, y: 10 }, 2)).not.toBeNull();
  });
});

describe('addShape', () => {
  it('makes the mark in the look given, as one change that names the stored file', () => {
    const doc = PdfLiveChanges.load();
    const origins: unknown[] = [];
    doc.on('update', (_update: Uint8Array, origin: unknown) => origins.push(origin));
    const made = addShape(
      doc,
      { page, stored },
      shapeOf('rectangle', { x: 10, y: 20 }, { x: 110, y: 70 }, 2),
      by('s1'),
    );
    expect(made.ok).toBe(true);
    expect(PdfLiveChanges.marks(doc)).toEqual([
      {
        id: 's1',
        kind: 'rectangle',
        page,
        rect: [10, 20, 110, 70],
        width: 2,
        ...SHAPE_LOOK,
        author: 'Ada',
        createdAt: T,
        modifiedAt: T,
      },
    ]);
    expect(PdfLiveChanges.stored(doc)).toEqual(stored);
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('makes a Line of its ends, beside a mark made before it', () => {
    const doc = PdfLiveChanges.load();
    addShape(doc, { page, stored }, shapeOf('arrow', { x: 0, y: 0 }, { x: 9, y: 9 }, 2), by('a0'));
    addShape(
      doc,
      { page, stored },
      shapeOf('line', { x: 10, y: 20 }, { x: 110, y: 70 }, 2),
      by('l1'),
    );
    expect(PdfLiveChanges.marks(doc).map((mark) => mark.kind)).toEqual(['arrow', 'line']);
    expect(PdfLiveChanges.marks(doc)[1]).toMatchObject({ line: [10, 20, 110, 70] });
  });

  it('makes a Polygon, a Cloud or Connected lines of its corners, in the look given', () => {
    const doc = PdfLiveChanges.load();
    const look = { ...SHAPE_LOOK, fill: '#fde293' };
    const corners = [0, 0, 40, 0, 20, 30];
    const made = addShape(
      doc,
      { page, stored },
      { kind: 'cloud', corners, width: 2, fill: '#fde293' },
      { ...by('c1'), look },
    );
    expect(made.ok).toBe(true);
    expect(PdfLiveChanges.mark(doc, 'c1')).toMatchObject({
      kind: 'cloud',
      corners,
      fill: '#fde293',
    });
    addShape(
      doc,
      { page, stored },
      { kind: 'polyline', corners: [0, 0, 9, 9], width: 2 },
      by('p1'),
    );
    expect(PdfLiveChanges.mark(doc, 'p1')).toMatchObject({
      kind: 'polyline',
      corners: [0, 0, 9, 9],
    });
  });

  it('makes nothing of no shape, or of one no mark holds', () => {
    const doc = PdfLiveChanges.load();
    expect(addShape(doc, { page, stored }, null, by('s1'))).toEqual({
      ok: false,
      reason: 'no_shape',
    });
    const far = { kind: 'line', line: [0, 0, 1e9, 0], width: 2 } as const;
    expect(addShape(doc, { page, stored }, far, by('s2'))).toEqual({
      ok: false,
      reason: 'no_shape',
    });
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });

  it('is refused past PDF_MAX_MARKS', () => {
    const doc = PdfLiveChanges.load();
    doc.transact(() => {
      const marks = doc.getMap('marks');
      for (let n = 0; n < PDF_MAX_MARKS; n += 1) marks.set(`m${n}`, 1);
    });
    const shape = shapeOf('ellipse', { x: 10, y: 20 }, { x: 110, y: 70 }, 2);
    expect(addShape(doc, { page, stored }, shape, by('one-more'))).toEqual({
      ok: false,
      reason: 'pdf_too_many_marks',
    });
  });
});

// marks.md "On a page the file turns": a Rectangle or an Ellipse dragged on a page the file turns stands at the page's
// turn, its upright box the box as the person saw it; a Line keeps the points it was drawn through.
describe('a shape on a page the file turns', () => {
  it.each([90, 180, 270])('stands at the page’s turn, showing where it was dragged: %i', (turn) => {
    const doc = PdfLiveChanges.load();
    const shape = shapeOf('rectangle', { x: 100, y: 200 }, { x: 140, y: 360 }, 2);
    addShape(doc, { page, stored, turn }, shape, by('r1'));
    const [mark] = PdfLiveChanges.marks(doc) as unknown as [
      { rect: [number, number, number, number]; turn?: number },
    ];
    expect(mark.turn).toBe(turn);
    // It shows as dragged: 40 wide and 160 high on the page as the file has it.
    expect(MarkTurn.shownBox(mark.rect, mark.turn)).toEqual([100, 200, 140, 360]);
  });

  it('keeps a Line’s points, and a shape on a page not turned upright', () => {
    const doc = PdfLiveChanges.load();
    addShape(
      doc,
      { page, stored, turn: 90 },
      shapeOf('line', { x: 0, y: 0 }, { x: 90, y: 9 }, 2),
      by('l1'),
    );
    addShape(
      doc,
      { page, stored, turn: 0 },
      shapeOf('ellipse', { x: 0, y: 0 }, { x: 90, y: 9 }, 2),
      by('e1'),
    );
    const made = (id: string) => PdfLiveChanges.marks(doc).find((mark) => mark.id === id);
    expect(made('l1')).toMatchObject({ kind: 'line', line: [0, 0, 90, 9] });
    expect(made('e1')).toMatchObject({ kind: 'ellipse', rect: [0, 0, 90, 9] });
    expect(made('e1')).not.toHaveProperty('turn');
  });
});

// marks.md "Making a mark": a new mark takes its tool's look, a Line's last end and its opacity among it.
describe('addShape with a tool’s other parts', () => {
  it('gives a Line its tool’s last end and opacity, and an Arrow its own end where the tool keeps that', () => {
    const doc = PdfLiveChanges.load();
    const look = { ...SHAPE_LOOK, opacity: 0.5, lineEnd: 'circle' as const };
    addShape(doc, { page, stored }, shapeOf('line', { x: 0, y: 0 }, { x: 90, y: 9 }, 2), {
      ...by('l2'),
      look,
    });
    addShape(doc, { page, stored }, shapeOf('arrow', { x: 0, y: 0 }, { x: 90, y: 9 }, 2), {
      ...by('a2'),
      look: { ...SHAPE_LOOK, lineEnd: 'open-arrow' as const },
    });
    const marks = PdfLiveChanges.marks(doc);
    const line = marks.find((mark) => mark.id === 'l2');
    const arrow = marks.find((mark) => mark.id === 'a2');
    expect(line).toMatchObject({ kind: 'line', opacity: 0.5, lineEnd: 'circle' });
    expect(arrow).not.toHaveProperty('lineEnd');
  });
});
