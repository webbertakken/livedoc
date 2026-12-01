// The comments panel's refining (docs/specs/012-collaboration/review-surfaces.md "The comments panel"; for a PDF
// docs/specs/035-pdf-documents/comments.md "The comments panel"): a search, filters by author, kind of anchor, colour and
// a range of places, and the sorts. A kind turns it on and hands its rows their facets; the whose and which filters
// (comment-filters.ts) narrow first. Pure.
import type { Comment } from '@livedoc/document';
import { isFileComment } from './office-comments';
import type { ReviewThreadRow } from './comment-filters';

export const REVIEW_SORTS = ['place', 'author', 'date', 'kind', 'unread', 'colour'] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number];

/** Each sort by name: the panel's list and its telemetry. Place reads "Page", the one kind that sorts by place being a
 *  PDF. */
export const REVIEW_SORT_WORDS: Readonly<Record<ReviewSort, string>> = {
  place: 'Page',
  author: 'Author',
  date: 'Date',
  kind: 'Kind',
  unread: 'Unread',
  colour: 'Colour',
};

export type ReviewRefine = {
  /** Words every one of which one comment holds; '' for none. */
  readonly search: string;
  /** An author's id (`authorOf`), or null for anyone. */
  readonly author: string | null;
  /** An anchor kind's name, or null for any. */
  readonly kind: string | null;
  /** A colour's name, or null for any. */
  readonly colour: string | null;
  /** The first and the last place kept, either open-ended (null). */
  readonly from: number | null;
  readonly to: number | null;
  readonly sort: ReviewSort;
};

const INITIAL: ReviewRefine = {
  search: '',
  author: null,
  kind: null,
  colour: null,
  from: null,
  to: null,
  sort: 'place',
};

export const ReviewRefine = {
  initial: INITIAL,
  /** Whether the search or a filter leaves threads out. */
  isNarrowed: (refine: ReviewRefine): boolean =>
    refine.search.trim() !== '' ||
    refine.author !== null ||
    refine.kind !== null ||
    refine.colour !== null ||
    refine.from !== null ||
    refine.to !== null,
  /** Clear all: every filter and the search back to all; the sort stays (comments.md, (default)). */
  cleared: (refine: ReviewRefine): ReviewRefine => ({ ...INITIAL, sort: refine.sort }),
} as const;

/** A comment's author's id: their key, else (a file's comment) their name. */
export const authorOf = (comment: Comment): string =>
  comment.authorId ? comment.authorId : `name:${comment.authorName}`;

/** Words as compared: accents and case aside. */
const folded = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

const wordsOf = (search: string): string[] => folded(search).split(/\s+/).filter(Boolean);

const holdsWords = (row: ReviewThreadRow, words: readonly string[]): boolean =>
  words.length === 0 ||
  row.comments.some((c) => {
    const text = folded(c.text);
    return words.every((word) => text.includes(word));
  });

const inRange = (row: ReviewThreadRow, from: number | null, to: number | null): boolean =>
  (from === null && to === null) ||
  (row.place !== undefined &&
    (from === null || row.place >= from) &&
    (to === null || row.place <= to));

/** The rows the search and the filters let through, in the order given. */
export function refineRows(
  rows: readonly ReviewThreadRow[],
  refine: ReviewRefine,
): ReviewThreadRow[] {
  const words = wordsOf(refine.search);
  return rows.filter(
    (row) =>
      holdsWords(row, words) &&
      (refine.author === null || row.comments.some((c) => authorOf(c) === refine.author)) &&
      (refine.kind === null || row.anchorKind === refine.kind) &&
      (refine.colour === null || row.colour === refine.colour) &&
      inRange(row, refine.from, refine.to),
  );
}

const latest = (row: ReviewThreadRow): number =>
  row.comments.reduce((at, c) => Math.max(at, c.createdAt), 0);

const byName =
  (name: (row: ReviewThreadRow) => string | undefined) =>
  (a: ReviewThreadRow, b: ReviewThreadRow): number => {
    const x = name(a);
    const y = name(b);
    if (x === undefined || y === undefined) return x === y ? 0 : x === undefined ? 1 : -1;
    return x.localeCompare(y);
  };

const ORDERS: Record<
  Exclude<ReviewSort, 'place'>,
  (a: ReviewThreadRow, b: ReviewThreadRow) => number
> = {
  author: byName((row) => row.comments[0]?.authorName),
  date: (a, b) => latest(b) - latest(a),
  kind: byName((row) => row.anchorKind),
  unread: (a, b) => Number(b.unread === true) - Number(a.unread === true),
  colour: byName((row) => row.colour),
};

/** The rows in a sort's order; ties keep the order given, the kind's place order. */
export function sortRows(rows: readonly ReviewThreadRow[], sort: ReviewSort): ReviewThreadRow[] {
  return sort === 'place' ? [...rows] : [...rows].sort(ORDERS[sort]);
}

export type ReviewChoice = { readonly id: string; readonly label: string };

const sortedChoices = (choices: Map<string, string>): ReviewChoice[] =>
  [...choices].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label));

/** An author the comment names no one for, as a row's "Go to comment by someone". */
const UNNAMED = 'Someone';

/** Everyone who wrote a comment in the rows, each by their latest name; a file's "Name (from the file)". */
export function authorChoices(rows: readonly ReviewThreadRow[]): ReviewChoice[] {
  const names = new Map<string, { label: string; at: number }>();
  for (const row of rows)
    for (const c of row.comments) {
      const id = authorOf(c);
      const name = c.authorName || UNNAMED;
      const label = isFileComment(c) ? `${name} (from the file)` : name;
      const had = names.get(id);
      if (!had || c.createdAt >= had.at) names.set(id, { label, at: c.createdAt });
    }
  return sortedChoices(new Map([...names].map(([id, { label }]) => [id, label])));
}

const facetChoices = (values: readonly (string | undefined)[]): ReviewChoice[] =>
  sortedChoices(new Map(values.filter((v): v is string => v !== undefined).map((v) => [v, v])));

/** The anchor kinds the rows hold. */
export const kindChoices = (rows: readonly ReviewThreadRow[]): ReviewChoice[] =>
  facetChoices(rows.map((row) => row.anchorKind));

/** The colours the rows hold. */
export const colourChoices = (rows: readonly ReviewThreadRow[]): ReviewChoice[] =>
  facetChoices(rows.map((row) => row.colour));

/** How many the panel shows of how many: "3 of 12 comments", or under Marks without comments, "2 of 5 marks". */
export const shownLabel = (shown: number, total: number, marks = false): string =>
  `${shown} of ${total} ${marks ? (total === 1 ? 'mark' : 'marks') : total === 1 ? 'comment' : 'comments'}`;
