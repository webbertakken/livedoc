// docs/specs/035-pdf-documents/comments.md "Summary": what the comments summary says of each thread, in what order.
import { describe, expect, it } from 'vitest';
import { Mark, PageName, type PageInfo, type PdfThread } from '@livedoc/pdf-documents';
import { pdfCommentRows } from './pdf-comment-rows';
import {
  pdfCommentsSummary,
  SUMMARY_FAILED_COPY,
  summaryFileName,
  summaryRowsOn,
} from './pdf-comments-summary';

const P1 = PageName.ofObject(3);
const P2 = PageName.ofObject(7);
const PAGES: PageInfo[] = [
  { name: P1, width: 600, height: 800, rotation: 0, label: null },
  { name: P2, width: 600, height: 800, rotation: 0, label: 'iv' },
];
const BASE = { opacity: 1, author: 'Ada', createdAt: 1, colour: '#fdf1a9' };
const LONG = 'quarterly results that run on far past the forty characters a panel label shows';
const highlight = Mark.highlight({
  ...BASE,
  id: 'h',
  page: P1,
  text: LONG,
  quads: [[72, 700, 300, 700, 72, 684, 300, 684]],
})!;
const square = Mark.shape('rectangle', {
  ...BASE,
  id: 's',
  page: P2,
  rect: [10, 10, 90, 40],
  width: 2,
})!;
const bare = Mark.shape('ellipse', {
  ...BASE,
  id: 'e',
  page: P2,
  rect: [10, 10, 90, 40],
  width: 2,
})!;
const marks = new Map([highlight, square, bare].map((mark) => [mark.id, mark] as const));

const thread = (mark: string, resolved = false, more: Partial<PdfThread> = {}): PdfThread => ({
  mark,
  resolved,
  comments: [
    {
      id: `c-${mark}`,
      text: 'Why?\nReally.',
      at: 10,
      author: { key: 'k', name: 'Ada', colour: '#123' },
    },
  ],
  states: [],
  ...more,
});
const fromFile = thread('s', true, {
  comments: [
    {
      id: 'f1',
      text: 'From Acrobat',
      at: 0,
      author: { name: 'Kim', colour: '#999', fromFile: true },
    },
    { id: 'f2', text: 'Nameless', at: 20, author: { name: '', colour: '#999', fromFile: true } },
  ],
});
const gone = thread('x');

const pageOf = (page: PageName) => {
  const at = PAGES.findIndex((each) => each.name === page);
  return at < 0 ? null : at + 1;
};
const rows = pdfCommentRows([thread('h'), fromFile, gone], marks, pageOf);
const context = { documentName: 'Q3 report', marks, pages: PAGES, when: (at: number) => `t${at}` };

describe('pdfCommentsSummary', () => {
  it('names the document and counts the threads, marks without comments left out', () => {
    const summary = pdfCommentsSummary(rows, context);
    expect(summary.title).toBe('Comments on Q3 report');
    expect(summary.count).toBe('3 comment threads');
    expect(pdfCommentsSummary(rows.slice(0, 1), context).count).toBe('1 comment thread');
  });

  it('heads each page with its number and the file’s label, the gone threads last', () => {
    const summary = pdfCommentsSummary(rows, context);
    expect(summary.sections.map((section) => section.heading)).toEqual([
      'Page 1',
      'Page 2 (iv)',
      'On deleted content',
    ]);
  });

  it('heads the threads on flattened marks apart from those on deleted ones', () => {
    const flat = pdfCommentRows([{ ...thread('y'), flattened: true }, gone], marks, pageOf);
    expect(pdfCommentsSummary(flat, context).sections.map((section) => section.heading)).toEqual([
      'On flattened content',
      'On deleted content',
    ]);
  });

  it('names each thread’s mark with the whole text it covers, and its state', () => {
    const [page1, page2, deleted] = pdfCommentsSummary(rows, context).sections;
    expect(page1!.threads[0]).toMatchObject({ head: `Highlight on '${LONG}'`, state: 'Open' });
    expect(page2!.threads[0]).toMatchObject({ head: 'Rectangle', state: 'Resolved' });
    expect(deleted!.threads[0]).toMatchObject({ head: 'Comment', state: 'Open' });
  });

  it('says each comment’s author and time, a file’s author as the file’s, an undated one without a time', () => {
    const [page1, page2] = pdfCommentsSummary(rows, context).sections;
    expect(page1!.threads[0]!.comments).toEqual([{ byline: 'Ada · t10', words: 'Why?\nReally.' }]);
    expect(page2!.threads[0]!.comments).toEqual([
      { byline: 'Kim (from the file)', words: 'From Acrobat' },
      { byline: 'From the file · t20', words: 'Nameless' },
    ]);
  });

  it('names a highlight whose text is blank by its kind alone', () => {
    const blank = Mark.highlight({ ...highlight, text: '  ' })!;
    const summary = pdfCommentsSummary(
      pdfCommentRows([thread('h')], new Map([['h', blank]]), pageOf),
      { ...context, marks: new Map([['h', blank]]) },
    );
    expect(summary.sections[0]!.threads[0]!.head).toBe('Highlight');
  });
});

describe('summaryRowsOn', () => {
  it('keeps the threads on the pages printed, and the gone ones only where all are', () => {
    expect(summaryRowsOn(rows, null).map((row) => row.id)).toEqual(['h', 's', 'x']);
    expect(summaryRowsOn(rows, [1]).map((row) => row.id)).toEqual(['s']);
  });
});

describe('summaryFileName', () => {
  it('is the document’s name with comments and the format', () => {
    expect(summaryFileName('Q3 report', 'pdf')).toBe('Q3 report comments.pdf');
    expect(summaryFileName('  ', 'txt')).toBe('Untitled PDF comments.txt');
  });

  it('has its own words for a summary that cannot be made', () => {
    expect(SUMMARY_FAILED_COPY).toBe('The comments summary couldn’t be made.');
  });
});
