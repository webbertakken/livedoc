// docs/specs/035-pdf-documents/comments.md "Anchors": a mark with an open thread shows its count, and a press on it
// opens the thread, or on any mark a draft for one who comments; a resolved thread shows none.
import { describe, expect, it } from 'vitest';
import { Mark, PageName, PageReading } from '@livedoc/pdf-documents';
import { INSERT_LOOK } from './pdf-insert-text';
import { NOTE_LOOK } from './pdf-note';
import { openThreadCounts, placedDraftOf, pressedMark } from './pdf-page-threads';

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
      { mark: 'a', resolved: false, comments: [comment('1'), comment('2')], states: [] },
      { mark: 'b', resolved: true, comments: [comment('3')], states: [] },
    ]);
    expect([...counts]).toEqual([['a', 2]]);
  });
});

describe('pressedMark', () => {
  const marks = [shape('a', 0), shape('b', 200)];
  const counts = new Map([['b', 1]]);
  it('finds the mark with a thread a press reaches, and none on a mark without one for a reader', () => {
    expect(pressedMark(marks, counts, false, { x: 201, y: 101 }, 4)?.id).toBe('b');
    expect(pressedMark(marks, counts, false, { x: 1, y: 101 }, 4)).toBeNull();
    expect(pressedMark(marks, counts, false, { x: 400, y: 400 }, 4)).toBeNull();
  });
  it('finds any mark a press reaches for one who comments', () => {
    expect(pressedMark(marks, counts, true, { x: 1, y: 101 }, 4)?.id).toBe('a');
    expect(pressedMark(marks, counts, true, { x: 400, y: 400 }, 4)).toBeNull();
  });
});

// marks.md "Making a mark": a Note's or an Insert text's draft shows its glyph where it will be placed.
describe('placedDraftOf', () => {
  it('shows a Note’s draft where it will be placed, in its first look', () => {
    const reading = PageReading.of([0, 0, 612, 792], 0);
    expect(placedDraftOf({ page: 1, at: { x: 100, y: 500 }, reading })).toEqual({
      page: 1,
      shape: { kind: 'note', rect: [100, 480, 120, 500], colour: NOTE_LOOK.colour },
      ...NOTE_LOOK,
    });
  });

  it('shows an Insert text’s draft at its place, in its first look', () => {
    expect(
      placedDraftOf({ page: 2, insert: { rect: [98, 696, 102, 700], text: 'Hello' } }),
    ).toEqual({
      page: 2,
      shape: { kind: 'insert', rect: [98, 696, 102, 700] },
      ...INSERT_LOOK,
    });
  });

  it('shows nothing for any other draft', () => {
    expect(placedDraftOf({ mark: 'a', focus: false })).toBeNull();
    expect(
      placedDraftOf({ page: 0, selection: { text: 'x', quads: [] }, replace: true }),
    ).toBeNull();
    expect(placedDraftOf(null)).toBeNull();
  });
});
