// docs/specs/035-pdf-documents/comments.md "Anchors": a mark with an open thread shows its count, and a press on it
// opens the thread; a resolved thread shows none.
import { describe, expect, it } from 'vitest';
import { Mark, PageName } from '@livedoc/pdf-documents';
import { openThreadCounts, threadAt } from './pdf-page-threads';

const PAGE = PageName.ofObject(3);
const shape = (id: string, left: number) =>
  Mark.shape('rectangle', {
    id,
    page: PAGE,
    rect: [left, 100, left + 50, 150],
    width: 2,
    colour: '#123456',
    opacity: 1,
    author: 'Ada',
    createdAt: 1,
  })!;
const comment = (id: string) => ({ id, text: 'x', at: 1, author: { name: 'Ada', colour: '#1' } });

describe('openThreadCounts', () => {
  it('counts each open thread’s comments by its mark, leaving resolved ones out', () => {
    const counts = openThreadCounts([
      { mark: 'a', resolved: false, comments: [comment('1'), comment('2')] },
      { mark: 'b', resolved: true, comments: [comment('3')] },
    ]);
    expect([...counts]).toEqual([['a', 2]]);
  });
});

describe('threadAt', () => {
  const marks = [shape('a', 0), shape('b', 200)];
  const counts = new Map([['b', 1]]);
  it('finds the mark with a thread a press reaches, and none on a mark without one', () => {
    expect(threadAt(marks, counts, { x: 201, y: 101 }, 4)?.id).toBe('b');
    expect(threadAt(marks, counts, { x: 1, y: 101 }, 4)).toBeNull();
    expect(threadAt(marks, counts, { x: 400, y: 400 }, 4)).toBeNull();
  });
});
