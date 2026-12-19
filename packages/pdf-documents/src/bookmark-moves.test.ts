// document-tools.md "Changing bookmarks": Move up, Move down, Indent and Outdent, a drop before, after or inside
// another, the moves not made (past the depth limit, under itself, beside a bookmark that may not be named), and the
// entries a move writes, ranked anew where two neighbours stand at one rank.
import { describe, expect, it } from 'vitest';
import { BookmarkMoves, type BookmarkPlace } from './bookmark-moves';
import { Bookmarks, type BookmarkEntry, type BookmarkId, type FileBookmark } from './bookmarks';
import { PDF_BOOKMARK_MAX_DEPTH } from './limits';
import { PageOrder } from './page-order';

/** A (o:1) holding A1 (o:2) and A2 (o:3); B (o:4); C (o:5); then one under pages inserted, holding one (no ids). */
const FILE: readonly FileBookmark[] = [
  { id: 'o:1', title: 'A', depth: 0, target: null },
  { id: 'o:2', title: 'A1', depth: 1, target: null },
  { id: 'o:3', title: 'A2', depth: 1, target: null },
  { id: 'o:4', title: 'B', depth: 0, target: null },
  { id: 'o:5', title: 'C', depth: 0, target: null },
  { id: null, title: 'Inserted', depth: 0, target: null },
  { id: null, title: 'Inserted 1', depth: 1, target: null },
];

const outlineOf = (entries: Map<BookmarkId, BookmarkEntry> = new Map()) =>
  Bookmarks.shown(FILE, entries);
const at = (title: string, entries?: Map<BookmarkId, BookmarkEntry>) =>
  outlineOf(entries).findIndex((bookmark) => bookmark.title === title);

/** The outline after moving `title` to `place`: each bookmark's title and depth. */
const after = (title: string, place: BookmarkPlace | null) => {
  if (!place) throw new Error('no place');
  const outline = outlineOf();
  const moves = BookmarkMoves.moveTo(outline, at(title), place);
  const entries = new Map(moves.map(({ id, entry }) => [id, entry]));
  return outlineOf(entries).map(({ title: t, depth }) => `${'  '.repeat(depth)}${t}`);
};

describe('a move of the menu', () => {
  it('moves up and down among the bookmarks of one parent', () => {
    const outline = outlineOf();
    expect(after('B', BookmarkMoves.placeOf(outline, at('B'), 'up'))).toEqual([
      'B',
      'A',
      '  A1',
      '  A2',
      'C',
      'Inserted',
      '  Inserted 1',
    ]);
    expect(after('A1', BookmarkMoves.placeOf(outline, at('A1'), 'down')).slice(0, 3)).toEqual([
      'A',
      '  A2',
      '  A1',
    ]);
  });

  it('has nowhere to go up from the first, nor down from the last', () => {
    const outline = outlineOf();
    expect(BookmarkMoves.placeOf(outline, at('A'), 'up')).toBeNull();
    expect(BookmarkMoves.placeOf(outline, at('A2'), 'down')).toBeNull();
  });

  it('indents last under the bookmark before, and outdents right after its parent', () => {
    const outline = outlineOf();
    expect(after('B', BookmarkMoves.placeOf(outline, at('B'), 'indent')).slice(0, 5)).toEqual([
      'A',
      '  A1',
      '  A2',
      '  B',
      'C',
    ]);
    expect(after('A1', BookmarkMoves.placeOf(outline, at('A1'), 'outdent')).slice(0, 4)).toEqual([
      'A',
      '  A2',
      'A1',
      'B',
    ]);
  });

  it('never indents the first, nor outdents one at the top level', () => {
    const outline = outlineOf();
    expect(BookmarkMoves.placeOf(outline, at('A'), 'indent')).toBeNull();
    expect(BookmarkMoves.placeOf(outline, at('A1'), 'indent')).toBeNull();
    expect(BookmarkMoves.placeOf(outline, at('B'), 'outdent')).toBeNull();
  });

  it('moves none that may not be named, nor into one that may not be', () => {
    const outline = outlineOf();
    expect(BookmarkMoves.placeOf(outline, at('Inserted'), 'up')).toBeNull();
    expect(BookmarkMoves.placeOf(outline, at('Inserted 1'), 'outdent')).toBeNull();
    // C sits before Inserted: Move down passes it, at the top level; Inserted takes none under it.
    expect(BookmarkMoves.placeOf(outline, at('C'), 'down')).toEqual({ parent: null, index: 3 });
  });
});

describe('a drop', () => {
  it('goes before, after or last inside the bookmark dropped on', () => {
    const outline = outlineOf();
    expect(after('C', BookmarkMoves.dropPlace(outline, at('C'), at('A'), 'before'))[0]).toBe('C');
    expect(
      after('C', BookmarkMoves.dropPlace(outline, at('C'), at('A1'), 'after')).slice(0, 4),
    ).toEqual(['A', '  A1', '  C', '  A2']);
    expect(after('A', BookmarkMoves.dropPlace(outline, at('A'), at('B'), 'inside'))).toEqual([
      'B',
      '  A',
      '    A1',
      '    A2',
      'C',
      'Inserted',
      '  Inserted 1',
    ]);
  });

  it('is never on itself, under itself, inside or beside one that may not be named', () => {
    const outline = outlineOf();
    expect(BookmarkMoves.dropPlace(outline, at('A'), at('A'), 'after')).toBeNull();
    expect(BookmarkMoves.dropPlace(outline, at('A'), at('A2'), 'inside')).toBeNull();
    expect(BookmarkMoves.dropPlace(outline, at('B'), at('Inserted'), 'inside')).toBeNull();
    expect(BookmarkMoves.dropPlace(outline, at('B'), at('Inserted 1'), 'before')).toBeNull();
    expect(BookmarkMoves.dropPlace(outline, at('B'), at('Inserted'), 'after')).toEqual({
      parent: null,
      index: 3,
    });
  });

  it('writes nothing where the bookmark is there already', () => {
    const outline = outlineOf();
    const place = BookmarkMoves.dropPlace(outline, at('B'), at('C'), 'before');
    expect(place && BookmarkMoves.moveTo(outline, at('B'), place)).toEqual([]);
  });
});

describe('the depth limit', () => {
  it('makes no move that nests a bookmark, or the deepest under it, past the limit', () => {
    // A chain as deep as the limit allows, and B to go under its last.
    const deep: FileBookmark[] = Array.from({ length: PDF_BOOKMARK_MAX_DEPTH }, (_, depth) => ({
      id: `o:${depth + 10}` as BookmarkId,
      title: `L${depth}`,
      depth,
      target: null,
    }));
    const outline = Bookmarks.shown(
      [...deep, { id: 'o:4', title: 'B', depth: 0, target: null }],
      new Map(),
    );
    const b = outline.length - 1;
    expect(
      BookmarkMoves.dropPlace(outline, b, PDF_BOOKMARK_MAX_DEPTH - 2, 'inside'),
    ).not.toBeNull();
    expect(BookmarkMoves.dropPlace(outline, b, PDF_BOOKMARK_MAX_DEPTH - 1, 'inside')).toBeNull();
  });
});

describe('the entries a move writes', () => {
  it('set the parent and a rank between the new neighbours', () => {
    const outline = outlineOf();
    const place = BookmarkMoves.placeOf(outline, at('C'), 'up');
    expect(place && BookmarkMoves.moveTo(outline, at('C'), place)).toEqual([
      { id: 'o:5', entry: { parent: null, rank: expect.any(String) } },
    ]);
  });

  it('rank anew every bookmark that may be named where the neighbours stand at one rank', () => {
    const rank = PageOrder.ownRank(9);
    const entries = new Map<BookmarkId, BookmarkEntry>([
      ['n:x', { title: 'X', parent: null, rank }],
      ['n:y', { title: 'Y', parent: null, rank }],
    ]);
    const outline = outlineOf(entries);
    const place = BookmarkMoves.dropPlace(outline, at('A', entries), at('Y', entries), 'before');
    const moves = place ? BookmarkMoves.moveTo(outline, at('A', entries), place) : [];
    const ranked = new Map(entries);
    for (const { id, entry } of moves) ranked.set(id, { ...ranked.get(id), ...entry });
    expect(
      outlineOf(ranked)
        .filter((bookmark) => bookmark.depth === 0)
        .map((bookmark) => bookmark.title),
    ).toEqual(['B', 'C', 'Inserted', 'X', 'A', 'Y']);
    expect(moves.map(({ id }) => id)).toEqual(['o:4', 'o:5', 'n:x', 'o:1', 'n:y']);
  });
});
