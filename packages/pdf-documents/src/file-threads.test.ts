// docs/specs/035-pdf-documents/comments.md "In the file": a mark with a thread both in LiveDoc and in the file shows
// one thread, the file's comments then LiveDoc's, resolved as LiveDoc says; what a bake wrote is not read again while
// the room holds the thread; a thread only the file holds is the file's, as it wrote it.
import { describe, expect, it } from 'vitest';
import type { OfficeComment } from '@livedoc/document';
import { PdfFileThreads, type FileThread } from './file-threads';
import type { PageName } from './page-name';
import type { PdfThread } from './threads';

const PAGE = 'p1' as PageName;
const fromFile = (id: string, at: number, name = 'Kim'): OfficeComment => ({
  id,
  text: `${id} words`,
  at,
  author: { name, colour: '#888888', fromFile: true },
});
const ours = (id: string, at: number): OfficeComment => ({
  id,
  text: `${id} words`,
  at,
  author: { key: 'k-ada', name: 'Ada', colour: '#112233' },
});
const fileThread = (
  mark: string,
  comments: { comment: OfficeComment; written?: boolean }[],
  resolved = false,
): FileThread => ({
  mark,
  page: PAGE,
  resolved,
  comments: comments.map(({ comment, written = false }) => ({ comment, written })),
});

describe('PdfFileThreads.merge', () => {
  it("shows a thread only the file holds as the file's, resolved as the file says", () => {
    const file = [
      fileThread('a', [{ comment: fromFile('a', 1) }, { comment: fromFile('r', 2) }], true),
    ];
    expect(PdfFileThreads.merge([], file)).toEqual([
      { mark: 'a', resolved: true, comments: [fromFile('a', 1), fromFile('r', 2)] },
    ]);
  });

  it("puts the file's comments before LiveDoc's on one mark, resolved as LiveDoc says", () => {
    const live: PdfThread[] = [{ mark: 'a', resolved: false, comments: [ours('mine', 5)] }];
    const file = [fileThread('a', [{ comment: fromFile('a', 1) }], true)];
    expect(PdfFileThreads.merge(live, file)).toEqual([
      { mark: 'a', resolved: false, comments: [fromFile('a', 1), ours('mine', 5)] },
    ]);
  });

  it('reads what a bake wrote only where the room holds no thread on the mark', () => {
    const file = [
      fileThread('a', [
        { comment: fromFile('a', 1) },
        { comment: fromFile('c1', 2, 'Ada'), written: true },
      ]),
      fileThread('b', [{ comment: fromFile('c9', 3, 'Ada'), written: true }]),
    ];
    const live: PdfThread[] = [{ mark: 'a', resolved: false, comments: [ours('c1', 2)] }];
    expect(PdfFileThreads.merge(live, file)).toEqual([
      { mark: 'a', resolved: false, comments: [fromFile('a', 1), ours('c1', 2)] },
      { mark: 'b', resolved: false, comments: [fromFile('c9', 3, 'Ada')] },
    ]);
  });

  it('keeps every thread only LiveDoc holds, all in order of their first comment', () => {
    const live: PdfThread[] = [{ mark: 'z', resolved: false, comments: [ours('z1', 1)] }];
    const file = [fileThread('b', [{ comment: fromFile('b', 9) }])];
    expect(PdfFileThreads.merge(live, file).map((t) => t.mark)).toEqual(['z', 'b']);
  });

  it('answers the same list where the file holds no thread', () => {
    const live: PdfThread[] = [{ mark: 'z', resolved: false, comments: [ours('z1', 1)] }];
    expect(PdfFileThreads.merge(live, [])).toBe(live);
  });

  it('names each comment the file holds, and the page of each thread the file holds', () => {
    const file = [fileThread('a', [{ comment: fromFile('a', 1) }, { comment: fromFile('r', 2) }])];
    expect(PdfFileThreads.pages(file)).toEqual(new Map([['a', PAGE]]));
    expect(PdfFileThreads.isFiles(fromFile('a', 1))).toBe(true);
    expect(PdfFileThreads.isFiles(ours('c', 1))).toBe(false);
  });
});
