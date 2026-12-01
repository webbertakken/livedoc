import { describe, expect, it } from 'vitest';
import type { Comment } from '@livedoc/document';
import type { ReviewThreadRow } from './comment-filters';
import {
  authorChoices,
  authorOf,
  colourChoices,
  kindChoices,
  refineRows,
  ReviewRefine,
  shownLabel,
  sortRows,
} from './comment-refine';

const comment = (
  text: string,
  over: Partial<Comment> & { fromFile?: true } = {},
): Comment & { fromFile?: true } => ({
  id: text,
  text,
  createdAt: 1,
  authorName: 'Ada',
  authorColor: '#000',
  authorId: 'ada',
  ...over,
});

const row = (id: string, over: Partial<ReviewThreadRow> = {}): ReviewThreadRow => ({
  id,
  label: '',
  deleted: false,
  resolved: false,
  group: '',
  comments: [comment(id)],
  ...over,
});

const ids = (rows: readonly ReviewThreadRow[]) => rows.map((r) => r.id);
const refine = (over: Partial<ReviewRefine>): ReviewRefine => ({
  ...ReviewRefine.initial,
  ...over,
});

// comments.md "The comments panel": Search keeps threads where one comment holds every word, case and accents aside.
describe('refineRows: search', () => {
  const rows = [
    row('a', { comments: [comment('Revisit the Café numbers')] }),
    row('b', { comments: [comment('numbers'), comment('cafe later')] }),
    row('c'),
  ];

  it('keeps every row with no words', () => {
    expect(ids(refineRows(rows, refine({ search: '   ' })))).toEqual(['a', 'b', 'c']);
  });

  it('finds words in any comment, case and accents aside', () => {
    expect(ids(refineRows(rows, refine({ search: 'CAFE' })))).toEqual(['a', 'b']);
  });

  it('asks every word of one comment', () => {
    expect(ids(refineRows(rows, refine({ search: 'cafe numbers' })))).toEqual(['a']);
  });
});

// comments.md "The comments panel": Author, Kind, Colour and Pages; a thread with no facet is left out by any.
describe('refineRows: filters', () => {
  const rows = [
    row('a', { place: 1, anchorKind: 'Highlight', colour: 'Yellow' }),
    row('b', {
      place: 3,
      anchorKind: 'Note',
      colour: 'Red',
      comments: [comment('b'), comment('r', { authorId: 'bo', authorName: 'Bo' })],
    }),
    row('c', { deleted: true }),
  ];

  it('keeps the threads where the author wrote any comment', () => {
    expect(ids(refineRows(rows, refine({ author: 'bo' })))).toEqual(['b']);
  });

  it('keeps one kind and one colour', () => {
    expect(ids(refineRows(rows, refine({ kind: 'Highlight' })))).toEqual(['a']);
    expect(ids(refineRows(rows, refine({ colour: 'Red' })))).toEqual(['b']);
  });

  it('keeps the places from and to, either open-ended', () => {
    expect(ids(refineRows(rows, refine({ from: 2 })))).toEqual(['b']);
    expect(ids(refineRows(rows, refine({ to: 2 })))).toEqual(['a']);
    expect(ids(refineRows(rows, refine({ from: 1, to: 3 })))).toEqual(['a', 'b']);
    expect(ids(refineRows(rows, refine({ from: 3, to: 1 })))).toEqual([]);
  });

  it('leaves out a thread without the facet', () => {
    expect(ids(refineRows(rows, refine({ kind: 'Note', colour: 'Red', from: 1 })))).toEqual(['b']);
  });
});

describe('ReviewRefine', () => {
  it('is narrowed by the search or any filter, never by the sort', () => {
    expect(ReviewRefine.isNarrowed(ReviewRefine.initial)).toBe(false);
    expect(ReviewRefine.isNarrowed(refine({ sort: 'date', search: ' ' }))).toBe(false);
    for (const over of [
      { search: 'x' },
      { author: 'a' },
      { kind: 'k' },
      { colour: 'c' },
      { from: 1 },
      { to: 1 },
    ])
      expect(ReviewRefine.isNarrowed(refine(over))).toBe(true);
  });

  it('clears all but the sort', () => {
    expect(
      ReviewRefine.cleared(refine({ search: 'x', author: 'a', from: 2, sort: 'kind' })),
    ).toEqual(refine({ sort: 'kind' }));
  });
});

// comments.md "The comments panel": the sorts, ties in page order, a thread without the facet after those with one.
describe('sortRows', () => {
  const rows = [
    row('a', {
      anchorKind: 'Note',
      colour: 'Red',
      comments: [comment('a', { authorName: 'Cy', createdAt: 5 })],
    }),
    row('b', {
      comments: [comment('b', { authorName: 'Ada', createdAt: 1 }), comment('r', { createdAt: 9 })],
    }),
    row('c', {
      anchorKind: 'Highlight',
      colour: 'Blue',
      comments: [comment('c', { authorName: 'Bo', createdAt: 3 })],
    }),
    row('d', { anchorKind: 'Note', colour: 'Red', comments: [] }),
  ];

  it('keeps the place order', () => {
    expect(ids(sortRows(rows, 'place'))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('sorts by the first comment author, A to Z', () => {
    expect(ids(sortRows(rows, 'author'))).toEqual(['b', 'c', 'a', 'd']);
  });

  it('sorts by the latest comment, newest first', () => {
    expect(ids(sortRows(rows, 'date'))).toEqual(['b', 'a', 'c', 'd']);
  });

  it('sorts by kind and colour, ties in place order, none last', () => {
    expect(ids(sortRows(rows, 'kind'))).toEqual(['c', 'a', 'd', 'b']);
    expect(ids(sortRows(rows, 'colour'))).toEqual(['c', 'a', 'd', 'b']);
  });
});

describe('choices', () => {
  const rows = [
    row('a', {
      anchorKind: 'Note',
      colour: 'Red',
      comments: [
        comment('1', { authorName: 'Old name', createdAt: 1 }),
        comment('2', { authorId: undefined, authorName: 'Acrobat', fromFile: true, createdAt: 2 }),
      ],
    }),
    row('b', {
      anchorKind: 'Highlight',
      comments: [comment('3', { authorName: 'Ada', createdAt: 5 })],
    }),
    row('c'),
  ];

  it('lists each author once by their latest name, a file author as from the file', () => {
    expect(authorChoices(rows)).toEqual([
      { id: 'name:Acrobat', label: 'Acrobat (from the file)' },
      { id: 'ada', label: 'Ada' },
    ]);
  });

  it('lists a file author with no name as someone', () => {
    const nameless = [
      row('x', {
        comments: [comment('1', { authorId: undefined, authorName: '', fromFile: true })],
      }),
    ];
    expect(authorChoices(nameless)).toEqual([{ id: 'name:', label: 'Someone (from the file)' }]);
  });

  it('keeps an earlier name where a later comment came first', () => {
    const reversed = [
      row('x', {
        comments: [
          comment('1', { createdAt: 9 }),
          comment('2', { authorName: 'Old', createdAt: 2 }),
        ],
      }),
    ];
    expect(authorChoices(reversed)).toEqual([{ id: 'ada', label: 'Ada' }]);
  });

  it('lists only the kinds and colours the rows hold', () => {
    expect(kindChoices(rows)).toEqual([
      { id: 'Highlight', label: 'Highlight' },
      { id: 'Note', label: 'Note' },
    ]);
    expect(colourChoices(rows)).toEqual([{ id: 'Red', label: 'Red' }]);
  });

  it('names an author by key, else by name', () => {
    expect(authorOf(comment('x'))).toBe('ada');
    expect(authorOf(comment('x', { authorId: undefined, authorName: 'Acrobat' }))).toBe(
      'name:Acrobat',
    );
  });
});

describe('shownLabel', () => {
  it('says how many of how many', () => {
    expect(shownLabel(3, 12)).toBe('3 of 12 comments');
    expect(shownLabel(0, 1)).toBe('0 of 1 comment');
    expect(shownLabel(1, 1, true)).toBe('1 of 1 mark');
    expect(shownLabel(2, 5, true)).toBe('2 of 5 marks');
  });
});

describe('sortRows: unread', () => {
  it('puts the unread first, each part in place order', () => {
    const rows = [row('a'), row('b', { unread: true }), row('c'), row('d', { unread: true })];
    expect(ids(sortRows(rows, 'unread'))).toEqual(['b', 'd', 'a', 'c']);
  });
});
