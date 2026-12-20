// docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark": Mark pages marks each page as shown,
// its crop box, holding the text under it, as one change; marks past the document's limit are refused whole.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  Mark,
  PageName,
  PDF_MAX_MARKS,
  PdfLiveChanges,
  type PageMatrix,
} from '@livedoc/pdf-documents';
import { addPageRedactions, areaCovered, pageShown, REDACTION_LOOK } from './pdf-redaction-mark';

const STORED = { blob: 'a'.repeat(64) as BlobKey, pages: 2 };
const BY = {
  author: 'Ada',
  authorKey: 'k-ada',
  now: 1,
  id: (() => {
    let n = 0;
    return () => `m${(n += 1)}`;
  })(),
};
const FIRST = PageName.ofObject(3);
const SECOND = PageName.ofObject(5);

describe('pageShown', () => {
  it('turns the view back to the crop box in the page’s own space', () => {
    // A Letter page cropped to start at (10, 20): view y runs down from its top.
    const matrix: PageMatrix = [1, 0, 0, -1, -10, 812];
    expect(pageShown(matrix, 500, 700)).toEqual([10, 112, 510, 812]);
  });

  it('reads a page turned a quarter as the same box', () => {
    // Turned 90° clockwise: x' = y, y' = x, for a 612 by 792 page shown 792 wide.
    const matrix: PageMatrix = [0, 1, 1, 0, 0, 0];
    expect(pageShown(matrix, 792, 612)).toEqual([0, 0, 612, 792]);
  });

  it('is null for a matrix that cannot be turned back', () => {
    expect(pageShown([0, 0, 0, 0, 0, 0], 612, 792)).toBeNull();
  });
});

describe('addPageRedactions', () => {
  const pages = [
    { page: FIRST, covered: areaCovered([0, 0, 612, 792], 'Ada Lovelace') },
    { page: SECOND, covered: areaCovered([0, 0, 612, 792], '') },
  ];

  it('marks each page as one change, in the tool’s first look', () => {
    const doc = PdfLiveChanges.load();
    const changes: number[] = [];
    doc.on('afterTransaction', (transaction: Y.Transaction) => {
      if (transaction.changed.size > 0) changes.push(1);
    });
    const made = addPageRedactions(doc, STORED, pages, BY);
    expect(made.ok).toBe(true);
    expect(changes).toHaveLength(1);
    expect(PdfLiveChanges.marks(doc)).toEqual([
      expect.objectContaining({
        kind: 'redaction',
        page: FIRST,
        quads: [Mark.quadOf([0, 0, 612, 792])],
        text: 'Ada Lovelace',
        colour: REDACTION_LOOK.colour,
        fill: '#000000',
      }),
      expect.objectContaining({ kind: 'redaction', page: SECOND, text: '' }),
    ]);
    expect(Mark.isAreaRedaction(PdfLiveChanges.marks(doc)[0]!)).toBe(true);
  });

  it('refuses the marks whole where they would pass the limit', () => {
    const doc = PdfLiveChanges.load();
    const marks = doc.getMap('marks');
    doc.transact(() => {
      for (let n = 0; n < PDF_MAX_MARKS - 1; n += 1) marks.set(`x${n}`, new Y.Map());
    });
    expect(addPageRedactions(doc, STORED, pages, BY)).toEqual({
      ok: false,
      reason: 'pdf_too_many_marks',
    });
    expect(marks.size).toBe(PDF_MAX_MARKS - 1);
  });

  it('covers nothing where no page is given', () => {
    const doc = PdfLiveChanges.load();
    expect(addPageRedactions(doc, STORED, [], BY)).toEqual({
      ok: false,
      reason: 'nothing_covered',
    });
  });
});
