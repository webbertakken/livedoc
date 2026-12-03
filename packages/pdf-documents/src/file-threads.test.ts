// docs/specs/035-pdf-documents/comments.md "In the file": a mark with a thread both in LiveDoc and in the file shows
// one thread, the file's comments then LiveDoc's, resolved as LiveDoc says; what a bake wrote is not read again while
// the room holds the thread; a thread only the file holds is the file's, as it wrote it.
import { describe, expect, it } from 'vitest';
import type { OfficeComment } from '@livedoc/document';
import { PdfFileThreads, type FileThread } from './file-threads';
import type { PageName } from './page-name';
import type { PdfThreadState } from './thread-states';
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
  states: { state: PdfThreadState; written?: boolean }[] = [],
): FileThread => ({
  mark,
  page: PAGE,
  resolved,
  comments: comments.map(({ comment, written = false }) => ({ comment, written })),
  states: states.map(({ state, written = false }) => ({ state, written })),
});
const fileState = (
  id: string,
  at: number,
  state: PdfThreadState['state'] = 'Accepted',
): PdfThreadState => ({
  id,
  state,
  at,
  by: { name: 'Kim', fromFile: true },
});
const ourState = (
  id: string,
  at: number,
  state: PdfThreadState['state'] = 'Rejected',
): PdfThreadState => ({
  id,
  state,
  at,
  by: { name: 'Ada', key: 'k-ada' },
});

describe('PdfFileThreads.merge', () => {
  it("shows a thread only the file holds as the file's, resolved as the file says", () => {
    const file = [
      fileThread('a', [{ comment: fromFile('a', 1) }, { comment: fromFile('r', 2) }], true),
    ];
    expect(PdfFileThreads.merge([], file)).toEqual([
      { mark: 'a', resolved: true, comments: [fromFile('a', 1), fromFile('r', 2)], states: [] },
    ]);
  });

  it("puts the file's comments before LiveDoc's on one mark, resolved as LiveDoc says", () => {
    const live: PdfThread[] = [
      { mark: 'a', resolved: false, comments: [ours('mine', 5)], states: [] },
    ];
    const file = [fileThread('a', [{ comment: fromFile('a', 1) }], true)];
    expect(PdfFileThreads.merge(live, file)).toEqual([
      { mark: 'a', resolved: false, comments: [fromFile('a', 1), ours('mine', 5)], states: [] },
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
    const live: PdfThread[] = [
      { mark: 'a', resolved: false, comments: [ours('c1', 2)], states: [] },
    ];
    expect(PdfFileThreads.merge(live, file)).toEqual([
      { mark: 'a', resolved: false, comments: [fromFile('a', 1), ours('c1', 2)], states: [] },
      { mark: 'b', resolved: false, comments: [fromFile('c9', 3, 'Ada')], states: [] },
    ]);
  });

  it('keeps every thread only LiveDoc holds, all in order of their first comment', () => {
    const live: PdfThread[] = [
      { mark: 'z', resolved: false, comments: [ours('z1', 1)], states: [] },
    ];
    const file = [fileThread('b', [{ comment: fromFile('b', 9) }])];
    expect(PdfFileThreads.merge(live, file).map((t) => t.mark)).toEqual(['z', 'b']);
  });

  it('answers the same list where the file holds no thread', () => {
    const live: PdfThread[] = [
      { mark: 'z', resolved: false, comments: [ours('z1', 1)], states: [] },
    ];
    expect(PdfFileThreads.merge(live, [])).toBe(live);
  });

  it('lists a thread’s states, the file’s then LiveDoc’s by time, leaving out what a bake wrote', () => {
    const live: PdfThread[] = [
      { mark: 'a', resolved: false, comments: [ours('c1', 2)], states: [ourState('s2', 6)] },
    ];
    const file = [
      fileThread('a', [{ comment: fromFile('a', 1) }], true, [
        { state: fileState('f1', 3) },
        { state: { ...ourState('s2', 6), by: { name: 'Ada', fromFile: true } }, written: true },
      ]),
      fileThread('b', [{ comment: fromFile('b', 4) }], false, [
        { state: fileState('f2', 5, 'None'), written: true },
      ]),
    ];
    const [a, b] = PdfFileThreads.merge(live, file);
    expect(a?.states).toEqual([fileState('f1', 3), ourState('s2', 6)]);
    expect(a?.resolved).toBe(false);
    expect(b?.states).toEqual([fileState('f2', 5, 'None')]);
  });

  it('names each comment the file holds, and the page of each thread the file holds', () => {
    const file = [fileThread('a', [{ comment: fromFile('a', 1) }, { comment: fromFile('r', 2) }])];
    expect(PdfFileThreads.pages(file)).toEqual(new Map([['a', PAGE]]));
    expect(PdfFileThreads.isFiles(fromFile('a', 1))).toBe(true);
    expect(PdfFileThreads.isFiles(ours('c', 1))).toBe(false);
  });
});
