// docs/specs/035-pdf-documents/comments.md "Anchors" (each shape's label), "The comments panel" (by page and place),
// "When the mark goes" (On deleted content, On a deleted page), "In the file" (a file's thread on a page not read yet,
// by its page).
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
  states: [],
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

  // comments.md "Anchors": an Insert text's label quotes its text; a file's, with none, reads as a Note's.
  it('quotes an Insert text’s text, and reads one with none as a Note', () => {
    const insert = (text: string) =>
      Mark.insert({ ...BASE, id: 'i', page: P1, rect: [1, 1, 5, 5], text })!;
    expect(anchorLabel(insert('results'), 3)).toBe("on 'results', page 3");
    expect(anchorLabel(insert(''), 3)).toBe('on page 3');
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

  // document-tools.md "Flattening": a thread whose mark was flattened says so, last with the gone.
  it('reads a thread whose mark was flattened as on flattened content', () => {
    const rows = pdfCommentRows(
      [{ ...thread('flat'), flattened: true }, thread('gone')],
      marks,
      pageOf,
    );
    expect(rows.filter((r) => r.deleted).map((r) => [r.id, r.deleted, r.goneLine])).toEqual([
      ['flat', true, 'On flattened content'],
      ['gone', true, undefined],
    ]);
  });

  // comments.md "When the mark goes": a thread whose page is deleted reads "On a deleted page".
  it('reads a mark on a page this PDF no longer shows as on a deleted page', () => {
    const [row] = pdfCommentRows([thread('later')], marks, () => null);
    expect(row).toMatchObject({
      id: 'later',
      deleted: true,
      label: '',
      goneLine: 'On a deleted page',
    });
    const [file] = pdfCommentRows([thread('o:40')], new Map(), () => null, new Map([['o:40', P2]]));
    expect(file).toMatchObject({ id: 'o:40', deleted: true, goneLine: 'On a deleted page' });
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
    expect(
      pdfCommentRows([thread('a'), thread('a2')], both, pageOf)
        .filter((r) => !r.bare)
        .map((r) => r.id),
    ).toEqual(['a', 'a2']);
  });
});

describe("pdfCommentRows with the file's own threads", () => {
  const fileThread = (mark: string): PdfThread => ({
    mark,
    resolved: true,
    comments: [
      {
        id: mark,
        text: 'Kim says',
        at: 1,
        author: { name: 'Kim', colour: '#6b7280', fromFile: true },
      },
    ],
    states: [],
  });
  const pageOf = (name: PageName) => (name === P1 ? 1 : name === P2 ? 2 : null);

  it("lists a file's thread whose mark is not read yet by its page, first on it, never to be reopened", () => {
    const marks = new Map([[highlight('high', P2).id, highlight('high', P2)]]);
    const rows = pdfCommentRows(
      [thread('high'), fileThread('o:9')],
      marks,
      pageOf,
      new Map([['o:9', P2]]),
    );
    expect(rows.map((r) => [r.id, r.label, r.deleted, r.onlyInFile])).toEqual([
      ['o:9', 'on page 2', false, true],
      ['high', "on 'quarterly results', page 2", false, undefined],
    ]);
  });

  it("labels a file's thread by its mark once read, and as gone where neither is known", () => {
    const marks = new Map([[ellipse('o:9', P1).id, ellipse('o:9', P1)]]);
    expect(
      pdfCommentRows([fileThread('o:9')], marks, pageOf, new Map([['o:9', P2]]))[0]!.label,
    ).toBe('on an area, page 1');
    expect(
      pdfCommentRows([fileThread('o:8')], marks, pageOf).find((r) => r.id === 'o:8')!.deleted,
    ).toBe(true);
  });
});

// comments.md "The comments panel": Author, Kind, Colour and Pages read each row's page, kind and colour by name.
describe('pdfCommentRows: the facets the panel filters by', () => {
  const pageOf = (name: PageName) => (name === P1 ? 1 : name === P2 ? 2 : null);

  it("gives a placed thread its page, its mark's kind and its colour by name", () => {
    const red = Mark.shape('ellipse', {
      ...BASE,
      colour: '#ba1d26',
      id: 'e',
      page: P2,
      rect: [10, 10, 90, 40],
      width: 2,
    })!;
    const marks = new Map([highlight('h'), red].map((m) => [m.id, m]));
    const rows = pdfCommentRows([thread('h'), thread('e'), thread('gone')], marks, pageOf);
    expect(rows.map((r) => [r.id, r.place, r.anchorKind, r.colour])).toEqual([
      ['h', 1, 'Highlight', '#fdf1a9'],
      ['e', 2, 'Ellipse', 'Red'],
      ['gone', undefined, undefined, undefined],
    ]);
  });

  it("gives a file's thread whose mark is not read yet its page alone", () => {
    const [row] = pdfCommentRows([thread('o:9')], new Map(), pageOf, new Map([['o:9', P2]]));
    expect([row!.place, row!.anchorKind, row!.colour]).toEqual([2, undefined, undefined]);
  });
});

// comments.md "The comments panel": Marks without comments lists every mark with no thread, by page and place.
describe('pdfCommentRows: marks without comments', () => {
  const pageOf = (name: PageName) => (name === P1 ? 1 : name === P2 ? 2 : null);

  it('lists a mark with no thread as a bare row in its place, and none on a page this PDF lacks', () => {
    const lost = ellipse('lost', PageName.ofObject(99));
    const marks = new Map([highlight('h'), ellipse('e', P2), lost].map((m) => [m.id, m]));
    const rows = pdfCommentRows([thread('h')], marks, pageOf);
    expect(rows.map((r) => [r.id, r.bare, r.label, r.comments.length])).toEqual([
      ['h', undefined, "on 'quarterly results', page 1", 1],
      ['e', true, 'on an area, page 2', 0],
    ]);
    expect(rows[1]).toMatchObject({
      place: 2,
      anchorKind: 'Ellipse',
      resolved: false,
      deleted: false,
    });
  });

  // marks.md "Changing a mark": a group answered as one is listed once, by its head.
  it('lists a group with no thread once, by its head', () => {
    const grouped = (id: string) =>
      Mark.shape('ellipse', {
        ...BASE,
        id,
        page: P1,
        rect: [10, 10, 90, 40],
        width: 2,
        group: 'g',
      })!;
    const marks = new Map([grouped('a'), grouped('g'), grouped('b')].map((m) => [m.id, m]));
    expect(pdfCommentRows([], marks, pageOf).map((r) => r.id)).toEqual(['g']);
  });
});
