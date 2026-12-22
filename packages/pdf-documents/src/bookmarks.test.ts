// document-tools.md "Changing bookmarks": an entry's id and properties as read, the outline shown with the entries over
// the file's (renamed, retargeted, deleted with what is under it, added under a parent, moved by rank), and the rank a
// bookmark added last takes; the live changes' `document` root as every reader reads it.
import { describe, expect, it } from 'vitest';
import { Bookmarks, type BookmarkEntry, type BookmarkId, type FileBookmark } from './bookmarks';
import { PdfLiveChanges } from './live-changes';
import { PageName } from './page-name';
import { PageOrder } from './page-order';
import { PdfChange, PdfChangeset } from './pdf-change';

const p = PageName.ofObject;
const to = (object: number): FileBookmark['target'] => ({
  kind: 'place',
  page: p(object),
  x: null,
  y: null,
});

/** Chapter 1 (o:6) holding Section 1.1 (o:7), then Website (o:8), then one under pages inserted (no id). */
const FILE: readonly FileBookmark[] = [
  { id: 'o:6', title: 'Chapter 1', depth: 0, target: to(3) },
  { id: 'o:7', title: 'Section 1.1', depth: 1, target: to(4) },
  { id: 'o:8', title: 'Website', depth: 0, target: { kind: 'address', address: 'https://a.b' } },
  { id: null, title: 'Inserted', depth: 0, target: to(9) },
];

const shown = (entries: [BookmarkId, BookmarkEntry][] = []) =>
  Bookmarks.shown(FILE, new Map(entries)).map(({ title, depth, parent, under }) => [
    title,
    depth,
    parent,
    under,
  ]);

describe('a bookmark’s id and entry', () => {
  it('reads an object’s or a fresh id, and nothing else', () => {
    expect(Bookmarks.parseId('o:12')).toBe('o:12');
    expect(Bookmarks.parseId('n:abc-1')).toBe('n:abc-1');
    expect(Bookmarks.parseId('o:0')).toBeNull();
    expect(Bookmarks.parseId('p:3')).toBeNull();
    expect(Bookmarks.idOfKey('bookmark:o:12')).toBe('o:12');
    expect(Bookmarks.idOfKey('properties')).toBeNull();
  });

  it('reads each property that holds, and leaves out what does not', () => {
    expect(
      Bookmarks.parseEntry({
        title: '  ',
        parent: 'x',
        rank: 'not a rank!',
        to: { page: 'p:3', top: 700, zoom: 99 },
        deleted: 'yes',
      }),
    ).toEqual({});
    expect(
      Bookmarks.parseEntry({
        title: 'Intro',
        parent: null,
        rank: PageOrder.ownRank(2),
        to: { page: 'p:3', top: null, zoom: 1.5 },
        deleted: true,
      }),
    ).toEqual({
      title: 'Intro',
      parent: null,
      rank: PageOrder.ownRank(2),
      to: { page: 'p:3', top: null, zoom: 1.5 },
      deleted: true,
    });
  });

  it('reads a look: bold and italic as true or false, a colour as #rrggbb or null', () => {
    expect(Bookmarks.parseEntry({ bold: true, italic: false, colour: '#ff0000' })).toEqual({
      bold: true,
      italic: false,
      colour: '#ff0000',
    });
    expect(Bookmarks.parseEntry({ colour: null })).toEqual({ colour: null });
    expect(Bookmarks.parseEntry({ bold: 'yes', italic: 1, colour: 'red' })).toEqual({});
  });

  it('reads an address it leads to as a reader opens it, and leads there', () => {
    expect(Bookmarks.parseTo({ address: 'https://example.com/a' })).toEqual({
      address: 'https://example.com/a',
    });
    expect(Bookmarks.targetOf({ address: 'mailto:ada@example.com' })).toEqual({
      kind: 'address',
      address: 'mailto:ada@example.com',
    });
    for (const address of ['javascript:alert(1)', ' https://a.b', 'x'.repeat(3000), 3])
      expect(Bookmarks.parseTo({ address })).toBeNull();
    expect(Bookmarks.parseEntry({ to: { address: 'file:///etc' } })).toEqual({});
  });

  it('takes a title of 1 to 255 characters, not all spaces', () => {
    expect(Bookmarks.isTitle('x'.repeat(255))).toBe(true);
    expect(Bookmarks.isTitle('x'.repeat(256))).toBe(false);
    expect(Bookmarks.isTitle(' ')).toBe(false);
  });

  it('offers a destination to one going to a place, an address or nowhere, never one running an action', () => {
    expect(Bookmarks.takesDestination(null)).toBe(true);
    expect(Bookmarks.takesDestination(to(3))).toBe(true);
    expect(Bookmarks.takesDestination({ kind: 'address', address: 'https://a.b' })).toBe(true);
    expect(Bookmarks.takesDestination({ kind: 'file', path: 'x.pdf' })).toBe(false);
    expect(Bookmarks.takesDestination({ kind: 'action', action: 'launch' })).toBe(false);
  });
});

describe('the outline shown', () => {
  it('is the file’s where nothing changed, with what is under each', () => {
    expect(shown()).toEqual([
      ['Chapter 1', 0, null, 1],
      ['Section 1.1', 1, 'o:6', 0],
      ['Website', 0, null, 0],
      ['Inserted', 0, null, 0],
    ]);
  });

  it('renames and retargets a bookmark of the file', () => {
    const outline = Bookmarks.shown(
      FILE,
      new Map([['o:8', { title: 'Site', to: { page: p(4), top: 300, zoom: null } }]]),
    );
    expect(outline[2]).toMatchObject({
      title: 'Site',
      target: { kind: 'place', page: p(4), x: null, y: 300 },
    });
  });

  it('shows a look changed over the file’s, and an added one plain until set', () => {
    const outline = Bookmarks.shown(
      [{ ...FILE[0]!, look: { bold: true, italic: false, colour: '#cc0000' } }, ...FILE.slice(1)],
      new Map<BookmarkId, BookmarkEntry>([
        ['o:6', { colour: null, italic: true }],
        ['n:a', { title: 'New', parent: null, rank: PageOrder.ownRank(9) }],
      ]),
    );
    expect(outline[0]!.look).toEqual({ bold: true, italic: true, colour: null });
    expect(outline.at(-1)!.look).toEqual({ bold: false, italic: false, colour: null });
  });

  it('leaves out a bookmark deleted, and those under it', () => {
    expect(shown([['o:6', { deleted: true }]])).toEqual([
      ['Website', 0, null, 0],
      ['Inserted', 0, null, 0],
    ]);
  });

  it('places one added under its parent by rank, last where its rank is the last', () => {
    const entries = new Map<BookmarkId, BookmarkEntry>();
    const rank = Bookmarks.lastRank(FILE, entries, 'o:6');
    entries.set('n:a', {
      title: 'Section 1.2',
      parent: 'o:6',
      rank,
      to: { page: p(4), top: null, zoom: null },
    });
    expect(shown([...entries])).toEqual([
      ['Chapter 1', 0, null, 2],
      ['Section 1.1', 1, 'o:6', 0],
      ['Section 1.2', 1, 'o:6', 0],
      ['Website', 0, null, 0],
      ['Inserted', 0, null, 0],
    ]);
    const top = Bookmarks.lastRank(FILE, entries, null);
    expect(shown([...entries, ['n:b', { title: 'End', parent: null, rank: top }]]).at(-1)).toEqual([
      'End',
      0,
      null,
      0,
    ]);
  });

  it('puts one added under a parent deleted, missing or under it at the top level', () => {
    const rank = PageOrder.ownRank(9);
    expect(
      shown([
        ['n:a', { title: 'Orphan', parent: 'n:missing', rank }],
        ['n:b', { title: 'Loop', parent: 'n:c', rank }],
        ['n:c', { title: 'Under loop', parent: 'n:b', rank }],
      ]).slice(4),
    ).toEqual([
      ['Orphan', 0, null, 0],
      ['Under loop', 0, null, 1],
      ['Loop', 1, 'n:c', 0],
    ]);
  });

  it('leaves out one added without a title or a rank', () => {
    expect(shown([['n:a', { parent: null }]])).toHaveLength(4);
  });
});

describe('bookmarks in the live changes', () => {
  it('are put whole where there is no entry, set where there is, read back and undone', () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [PdfChange.bookmark('o:6', false, { title: 'Intro' })]);
    const step = PdfChangeset.apply(doc, [
      PdfChange.bookmark('o:6', true, { to: { page: p(3), top: 10, zoom: null } }),
    ]);
    expect(PdfLiveChanges.bookmarks(doc).get('o:6')).toEqual({
      title: 'Intro',
      to: { page: p(3), top: 10, zoom: null },
    });
    if (!step.ok) throw new Error('refused');
    PdfChangeset.apply(doc, step.back);
    expect(PdfLiveChanges.bookmarks(doc).get('o:6')).toEqual({ title: 'Intro' });
  });

  it('leave out an entry under a key naming no bookmark', () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [{ root: 'document', id: 'bookmark:x', put: { title: 'A' } }]);
    expect(PdfLiveChanges.bookmarks(doc).size).toBe(0);
  });
});
