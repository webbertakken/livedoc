// docs/specs/035-pdf-documents/comments.md "Anchors" (each shape's label), "The comments panel" (by page and place),
// "When the mark goes" (On deleted content).
import { describe, expect, it } from 'vitest';
import { Mark, PageName, type PdfThread } from '@livedoc/pdf-documents';
import { anchorLabel, pdfCommentRows, QUOTE_SHOWN } from './pdf-comment-rows';

const P1 = PageName.ofObject(3);
const P2 = PageName.ofObject(7);
const BASE = { opacity: 1, author: 'Ada', createdAt: 1, colour: '#fdf1a9' };
const highlight = (id: string, page = P1, top = 700, text = 'quarterly results') =>
  Mark.highlight({
    ...BASE,
    id,
    page,
    text,
    quads: [[72, top, 300, top, 72, top - 16, 300, top - 16]],
  })!;
const ellipse = (id: string, page = P1) =>
  Mark.shape('ellipse', { ...BASE, id, page, rect: [10, 10, 90, 40], width: 2 })!;

const thread = (mark: string, at = 1, resolved = false): PdfThread => ({
  mark,
  resolved,
  comments: [
    { id: `c-${mark}`, text: 'Why?', at, author: { key: 'k', name: 'Ada', colour: '#123' } },
  ],
});

describe('anchorLabel', () => {
  it('quotes a stretch of text and names an area, each with its page', () => {
    expect(anchorLabel(highlight('h'), 3)).toBe("on 'quarterly results', page 3");
    expect(anchorLabel(ellipse('e'), 2)).toBe('on an area, page 2');
    expect(anchorLabel(highlight('w', P1, 700, '  \n '), 1)).toBe('on an area, page 1');
    const note = Mark.note({
      id: 'n',
      page: P1,
      rect: [0, 0, 20, 20],
      colour: '#fdf1a9',
      opacity: 1,
      author: 'A',
      createdAt: 1,
    })!;
    expect(anchorLabel(note, 4)).toBe('on page 4');
  });

  it('cuts a long quote with an ellipsis and folds its spaces', () => {
    const long = highlight('l', P1, 700, `a\n${'x'.repeat(QUOTE_SHOWN + 5)}`);
    expect(anchorLabel(long, 1)).toBe(`on 'a ${'x'.repeat(QUOTE_SHOWN - 2)}…', page 1`);
  });
});

describe('pdfCommentRows', () => {
  const marks = new Map(
    [highlight('low', P1, 300), highlight('high', P1, 700), ellipse('later', P2)].map((m) => [
      m.id,
      m,
    ]),
  );
  const pageOf = (name: PageName) => (name === P1 ? 1 : name === P2 ? 2 : null);

  it('lists threads by page and place, then those whose mark or page is gone', () => {
    const rows = pdfCommentRows(
      [thread('gone', 0), thread('later'), thread('low'), thread('high', 2, true)],
      marks,
      pageOf,
    );
    expect(rows.map((r) => [r.id, r.label, r.deleted, r.resolved])).toEqual([
      ['high', "on 'quarterly results', page 1", false, true],
      ['low', "on 'quarterly results', page 1", false, false],
      ['later', 'on an area, page 2', false, false],
      ['gone', '', true, false],
    ]);
    expect(rows[0]!.comments[0]).toMatchObject({ id: 'c-high', authorName: 'Ada', authorId: 'k' });
    expect(rows[0]!.assignee).toBeNull();
  });

  it('reads a mark on a page this PDF no longer shows as gone', () => {
    const [row] = pdfCommentRows([thread('later')], marks, () => null);
    expect(row).toMatchObject({ id: 'later', deleted: true, label: '' });
  });

  it('places two marks level with each other by their left edge', () => {
    const left = Mark.shape('rectangle', {
      ...BASE,
      id: 'a',
      page: P1,
      rect: [5, 10, 20, 40],
      width: 2,
    })!;
    const right = Mark.shape('rectangle', {
      ...BASE,
      id: 'b',
      page: P1,
      rect: [50, 10, 90, 40],
      width: 2,
    })!;
    const both = new Map([left, right].map((m) => [m.id, m]));
    expect(pdfCommentRows([thread('b'), thread('a')], both, pageOf).map((r) => r.id)).toEqual([
      'a',
      'b',
    ]);
    expect(pdfCommentRows([thread('a'), thread('a2')], both, pageOf).map((r) => r.id)).toEqual([
      'a',
      'a2',
    ]);
  });
});
