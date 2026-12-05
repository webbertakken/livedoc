// docs/specs/035-pdf-documents/marks.md "Making a mark": Insert text made with its thread, one change, one undo step;
// Replace text a Strikethrough over the selection and an Insert text at its end, grouped, the insert the head
// holding the thread; their first look the Strikethrough's.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  MarkGroups,
  PageName,
  PageReading,
  PdfLiveChanges,
  PdfThreads,
  type Quad,
} from '@livedoc/pdf-documents';
import { addInsertText, addReplaceText, INSERT_LOOK } from './pdf-insert-text';
import { TEXT_MARK_LOOKS } from './pdf-text-mark';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

const where = { page: PageName.ofObject(3), stored: { blob: 'a'.repeat(64) as BlobKey, pages: 1 } };
const by = { author: 'Ada', authorKey: 'k-ada', now: 5, id: 'i1' };
const comment = {
  id: 'c1',
  text: 'quarterly',
  at: 5,
  author: { key: 'k-ada', name: 'Ada', colour: '#1' },
};
const QUAD: Quad = [100, 708, 160, 708, 100, 700, 160, 700];

function origins(doc: ReturnType<typeof PdfLiveChanges.load>): unknown[] {
  const seen: unknown[] = [];
  doc.on('afterTransaction', (t: { origin: unknown }) => seen.push(t.origin));
  return seen;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('INSERT_LOOK', () => {
  it('is the Strikethrough’s first look', () => {
    expect(INSERT_LOOK).toEqual(TEXT_MARK_LOOKS.strikeout);
  });
});

describe('addInsertText', () => {
  it('makes the Insert text where it was placed and begins its thread, in one change', () => {
    const doc = PdfLiveChanges.load();
    const seen = origins(doc);
    const made = addInsertText(
      doc,
      where,
      { rect: [98, 696, 102, 700], text: 'Hello' },
      by,
      comment,
    );
    expect(made).toMatchObject({ ok: true });
    expect(PdfLiveChanges.marks(doc)).toEqual([
      expect.objectContaining({
        id: 'i1',
        kind: 'insert',
        rect: [98, 696, 102, 700],
        text: 'Hello',
        ...INSERT_LOOK,
        authorKey: 'k-ada',
      }),
    ]);
    expect(PdfThreads.read(doc)[0]).toMatchObject({ mark: 'i1' });
    expect(seen).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('makes nothing where the place is no Insert text', () => {
    const doc = PdfLiveChanges.load();
    expect(addInsertText(doc, where, { rect: [102, 696, 98, 700], text: '' }, by, comment)).toEqual(
      {
        ok: false,
        reason: 'no_text',
      },
    );
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });
});

describe('addReplaceText', () => {
  it('strikes the selection and puts the insert at its end, grouped under the insert, its thread on it', () => {
    const doc = PdfLiveChanges.load();
    const seen = origins(doc);
    const made = addReplaceText(
      doc,
      where,
      { text: 'quarterly', quads: [QUAD] },
      { ...by, strikeId: 's1' },
      comment,
    );
    expect(made).toMatchObject({ ok: true, mark: { id: 'i1' } });
    const marks = PdfLiveChanges.marks(doc);
    expect(marks).toHaveLength(2);
    expect(marks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 's1', kind: 'strikeout', group: 'i1', text: 'quarterly' }),
        expect.objectContaining({
          id: 'i1',
          kind: 'insert',
          group: 'i1',
          rect: [158, 696, 162, 700],
        }),
      ]),
    );
    expect(marks.find((mark) => mark.id === 'i1')).toMatchObject({
      text: 'quarterly',
      ...INSERT_LOOK,
    });
    expect(MarkGroups.head(marks, 's1')).toBe('i1');
    expect(PdfThreads.read(doc).map((thread) => thread.mark)).toEqual(['i1']);
    expect(seen).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('makes none of it where the insert would pass the most marks a PDF holds', () => {
    const doc = PdfLiveChanges.load();
    const real = PdfLiveChanges.addMark.bind(PdfLiveChanges);
    vi.spyOn(PdfLiveChanges, 'addMark')
      .mockImplementationOnce(real)
      .mockReturnValueOnce('pdf_too_many_marks');
    const made = addReplaceText(
      doc,
      where,
      { text: 'quarterly', quads: [QUAD] },
      { ...by, strikeId: 's1' },
      comment,
    );
    expect(made).toEqual({ ok: false, reason: 'pdf_too_many_marks' });
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    expect(PdfThreads.read(doc)).toEqual([]);
  });

  // marks.md "On a page the file turns": its insert stands at the page's turn.
  it('stands its insert at the turn of a page the file turns', () => {
    const doc = PdfLiveChanges.load();
    // The fixture's quad as a page the file turns a quarter holds text that reads upright once turned.
    const reading = PageReading.of([0, 0, 0, 0], 90);
    const turned = [0, 2, 4, 6].flatMap((at) => {
      const { x, y } = PageReading.toPage(reading, { x: QUAD[at]!, y: QUAD[at + 1]! });
      return [x, y];
    }) as unknown as Quad;
    addReplaceText(
      doc,
      { ...where, turn: 90 },
      { text: 'quarterly', quads: [turned] },
      { ...by, strikeId: 's1' },
      comment,
    );
    expect(PdfLiveChanges.mark(doc, 'i1')).toMatchObject({ kind: 'insert', turn: 90 });
  });

  it('makes nothing for a selection of no quads', () => {
    const doc = PdfLiveChanges.load();
    expect(
      addReplaceText(doc, where, { text: '', quads: [] }, { ...by, strikeId: 's1' }, comment),
    ).toEqual({ ok: false, reason: 'no_text' });
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });
});
