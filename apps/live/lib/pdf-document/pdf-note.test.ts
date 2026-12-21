// docs/specs/035-pdf-documents/marks.md "Making a mark": a Note placed by a press, its glyph PDF_NOTE_SIZE_PT square,
// its top left at the press, held on the page, in the comment colour; made with its thread as one undo step
// (comments.md "Anchors").
import { describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  MarkTurn,
  PDF_NOTE_SIZE_PT,
  PageName,
  PageReading,
  PdfLiveChanges,
  PdfThreads,
  NOTE_LOOK,
  MadeMarks,
  COMMENT_LOOK,
} from '@livedoc/pdf-documents';
import { addNote } from './pdf-note';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

const PAGE: [number, number, number, number] = [0, 0, 612, 792];
const where = {
  page: PageName.ofObject(3),
  stored: { blob: 'a'.repeat(64) as BlobKey, pages: 1 },
  reading: PageReading.of(PAGE, 0),
};
const by = { author: 'Ada', authorKey: 'k-ada', now: 5, id: 'n1' };
const comment = {
  id: 'c1',
  text: 'Why?',
  at: 5,
  author: { key: 'k-ada', name: 'Ada', colour: '#1' },
};

describe('placeNote', () => {
  const UPRIGHT = PageReading.of(PAGE, 0);
  it('puts its top left at the press', () => {
    expect(MadeMarks.placeNote({ x: 100, y: 500 }, UPRIGHT)).toEqual({
      rect: [100, 500 - PDF_NOTE_SIZE_PT, 120, 500],
    });
  });
  it('holds it on the page near an edge', () => {
    expect(MadeMarks.placeNote({ x: 605, y: 5 }, UPRIGHT)).toEqual({ rect: [592, 0, 612, 20] });
  });

  // marks.md "On a page the file turns": its top left at the press as the page reads, standing at the page's turn.
  it.each([90, 180, 270])(
    'stands at the turn of a page the file turns %i, its corner at the press',
    (turn) => {
      const reading = PageReading.of(PAGE, turn);
      const press = PageReading.toPage(reading, { x: 100, y: 500 });
      const { rect, turn: standing } = MadeMarks.placeNote(press, reading);
      expect(standing).toBe(turn);
      // Its own frame's top left, turned into place, is the press.
      const corner = MarkTurn.fromFrame({ x: rect[0], y: rect[3] }, {
        kind: 'note',
        rect,
        turn,
      } as never);
      expect(corner.x).toBeCloseTo(press.x, 9);
      expect(corner.y).toBeCloseTo(press.y, 9);
    },
  );
});

describe('addNote', () => {
  it('makes the Note in the comment colour and begins its thread in one change', () => {
    const doc = PdfLiveChanges.load();
    const origins: unknown[] = [];
    doc.on('afterTransaction', (t: { origin: unknown }) => origins.push(t.origin));
    const made = addNote(doc, where, { x: 100, y: 500 }, by, comment);
    expect(made).toMatchObject({ ok: true });
    expect(PdfLiveChanges.mark(doc, 'n1')).toMatchObject({
      kind: 'note',
      colour: NOTE_LOOK.colour,
      opacity: 1,
      authorKey: 'k-ada',
    });
    expect(NOTE_LOOK.colour).toBe(COMMENT_LOOK.colour);
    expect(PdfThreads.read(doc)).toEqual([expect.objectContaining({ mark: 'n1' })]);
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('makes nothing of what is no Note', () => {
    const doc = PdfLiveChanges.load();
    expect(addNote(doc, where, { x: 1, y: 1 }, { ...by, id: 'not an id' }, comment)).toEqual({
      ok: false,
      reason: 'no_note',
    });
  });

  it('makes neither where the PDF holds the most marks it may', () => {
    const doc = PdfLiveChanges.load();
    vi.spyOn(PdfLiveChanges, 'addMark').mockReturnValueOnce('pdf_too_many_marks');
    const made = addNote(doc, where, { x: 100, y: 500 }, { ...by, id: 'late' }, comment);
    expect(made).toEqual({ ok: false, reason: 'pdf_too_many_marks' });
    expect(PdfThreads.read(doc).some((t) => t.mark === 'late')).toBe(false);
  });
});
