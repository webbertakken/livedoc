// Moving bookmarks (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks": Move, Drag, Moves not made):
// where a bookmark of the outline shown goes for Move up, Move down, Indent and Outdent, or for a drop on another, and
// the entries that put it there, its `parent` and a `rank` between its new neighbours'. Pure: on the outline as
// `Bookmarks.shown` gives it, each bookmark by its index there.
import { compareRank, rankBetween } from '@livedoc/items';
import type { BookmarkEntry, BookmarkId, ShownBookmark } from './bookmarks';
import { PDF_BOOKMARK_MAX_DEPTH } from './limits';

/** A move of the More menu and its keys. */
export type BookmarkMove = 'up' | 'down' | 'indent' | 'outdent';

/** Where a dragged bookmark is dropped on another: before it, after it, or last under it. */
export type BookmarkDropSide = 'before' | 'after' | 'inside';

/** A place in the outline: a parent (null for the top level), and the index among its bookmarks, the moved one left out. */
export type BookmarkPlace = { readonly parent: BookmarkId | null; readonly index: number };

/** An entry a move writes: the bookmark moved takes `parent` and `rank`, any other given a rank anew only `rank`. */
export type BookmarkMoved = {
  readonly id: BookmarkId;
  readonly entry: Pick<BookmarkEntry, 'parent' | 'rank'>;
};

type Outline = readonly ShownBookmark[];

/** The index just past a bookmark and every one under it. */
const endOf = (outline: Outline, at: number): number => {
  let end = at + 1;
  while (end < outline.length && outline[end]!.depth > outline[at]!.depth) end += 1;
  return end;
};

/** How many levels lie under a bookmark: 0 for one with none. */
const heightOf = (outline: Outline, at: number): number => {
  let most = 0;
  for (let below = at + 1; below < endOf(outline, at); below += 1)
    most = Math.max(most, outline[below]!.depth - outline[at]!.depth);
  return most;
};

/** Whether a bookmark's parent may be named: it stands at the top level, or under one with an id. */
const parentNamed = (bookmark: ShownBookmark): boolean =>
  bookmark.depth === 0 || bookmark.parent !== null;

/** The bookmarks directly under `parent`, by index, in the order shown. */
const childrenOf = (outline: Outline, parent: BookmarkId | null): number[] =>
  outline.flatMap((bookmark, at) =>
    (parent === null ? bookmark.depth === 0 : bookmark.parent === parent) ? [at] : [],
  );

/** Whether `maybe` is `at` or under it. */
const within = (outline: Outline, at: number, maybe: number): boolean =>
  maybe >= at && maybe < endOf(outline, at);

/** The index of the bookmark of that id; -1 for none. */
const indexOf = (outline: Outline, id: BookmarkId | null): number =>
  id === null ? -1 : outline.findIndex((bookmark) => bookmark.id === id);

/** Whether `at` may stand at `place`: named, never under itself, and nested no deeper than the limit. */
const fits = (outline: Outline, at: number, place: BookmarkPlace): boolean => {
  if (outline[at]?.id == null) return false;
  const parentAt = indexOf(outline, place.parent);
  if (place.parent !== null && (parentAt < 0 || within(outline, at, parentAt))) return false;
  const depth = place.parent === null ? 0 : outline[parentAt]!.depth + 1;
  return depth + heightOf(outline, at) < PDF_BOOKMARK_MAX_DEPTH;
};

const placed = (outline: Outline, at: number, place: BookmarkPlace): BookmarkPlace | null =>
  fits(outline, at, place) ? place : null;

export const BookmarkMoves = {
  /** Where a move of the menu takes the bookmark at `at`; null where it has nowhere to go. */
  placeOf: (outline: Outline, at: number, move: BookmarkMove): BookmarkPlace | null => {
    const bookmark = outline[at];
    if (!bookmark?.id || !parentNamed(bookmark)) return null;
    const siblings = childrenOf(outline, bookmark.parent);
    const own = siblings.indexOf(at);
    switch (move) {
      case 'up':
        return own > 0 ? placed(outline, at, { parent: bookmark.parent, index: own - 1 }) : null;
      case 'down':
        return own < siblings.length - 1
          ? placed(outline, at, { parent: bookmark.parent, index: own + 1 })
          : null;
      case 'indent': {
        const before = outline[siblings[own - 1] ?? -1];
        if (!before?.id) return null;
        const index = childrenOf(outline, before.id).length;
        return placed(outline, at, { parent: before.id, index });
      }
      case 'outdent': {
        const parentAt = indexOf(outline, bookmark.parent);
        const parent = outline[parentAt];
        if (!parent || !parentNamed(parent)) return null;
        const index = childrenOf(outline, parent.parent).indexOf(parentAt) + 1;
        return placed(outline, at, { parent: parent.parent, index });
      }
    }
  },

  /** Where the bookmark at `from` goes dropped on the one at `onto`; null where it may not be dropped there. */
  dropPlace: (
    outline: Outline,
    from: number,
    onto: number,
    side: BookmarkDropSide,
  ): BookmarkPlace | null => {
    const target = outline[onto];
    if (!target || within(outline, from, onto)) return null;
    if (side === 'inside') {
      if (!target.id) return null;
      const index = childrenOf(outline, target.id).filter((at) => at !== from).length;
      return placed(outline, from, { parent: target.id, index });
    }
    if (!parentNamed(target)) return null;
    const siblings = childrenOf(outline, target.parent).filter((at) => at !== from);
    const index = siblings.indexOf(onto) + (side === 'after' ? 1 : 0);
    return placed(outline, from, { parent: target.parent, index });
  },

  /**
   * The entries that put the bookmark at `at` at `place`: its parent and a rank between its new neighbours'; where the
   * two stand at one rank, every bookmark there that may be named ranked anew in order. None where it is there already.
   */
  moveTo: (outline: Outline, at: number, place: BookmarkPlace): BookmarkMoved[] => {
    const bookmark = outline[at];
    if (!bookmark?.id || !fits(outline, at, place)) return [];
    const siblings = childrenOf(outline, place.parent).filter((other) => other !== at);
    const index = Math.max(0, Math.min(place.index, siblings.length));
    const before = outline[siblings[index - 1] ?? -1];
    const after = outline[siblings[index] ?? -1];
    const sameParent =
      place.parent === null ? bookmark.depth === 0 : bookmark.parent === place.parent;
    const already = sameParent && childrenOf(outline, place.parent).indexOf(at) === index;
    if (already) return [];
    const parent = { parent: place.parent };
    if (!before || !after || compareRank(before.rank, after.rank) < 0) {
      const rank = rankBetween(before?.rank ?? null, after?.rank ?? null);
      return [{ id: bookmark.id, entry: { ...parent, rank } }];
    }
    // Two neighbours at one rank: rank anew every bookmark that may be named, between those that may not.
    const order = [...siblings.slice(0, index), at, ...siblings.slice(index)];
    const moved: BookmarkMoved[] = [];
    let low: string | null = null;
    order.forEach((other, place) => {
      const shown = outline[other]!;
      if (!shown.id) {
        low = shown.rank;
        return;
      }
      const fixed = order.slice(place + 1).find((next) => !outline[next]!.id);
      const high = fixed === undefined ? null : outline[fixed]!.rank;
      const rank = rankBetween(
        low,
        high !== null && low !== null && compareRank(low, high) >= 0 ? null : high,
      );
      low = rank;
      moved.push({ id: shown.id, entry: other === at ? { ...parent, rank } : { rank } });
    });
    return moved;
  },
} as const;
