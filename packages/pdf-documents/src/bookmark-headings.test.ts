// document-tools.md "Making bookmarks from headings": a heading element's level, the body size, the headings by size
// (at least the ratio, at most two lines, a letter, the largest level 1, at most 6), what is listed past the most, and
// the bookmarks a choice makes: nested under the last of a smaller level, after every bookmark there is.
import { describe, expect, it } from 'vitest';
import { BookmarkHeadings, type HeadingFound, type SizedBlock } from './bookmark-headings';
import { Bookmarks } from './bookmarks';
import { PDF_HEADINGS_MAX } from './limits';
import { PageName } from './page-name';
import { PageOrder } from './page-order';

const block = (text: string, size: number, lines = 1, page = 0): SizedBlock => ({
  page,
  text,
  lines,
  size,
  top: 700,
});

describe('a heading element', () => {
  it('reads H1 to H6 by their number and H as 1, and nothing else', () => {
    expect(BookmarkHeadings.levelOf('H3')).toBe(3);
    expect(BookmarkHeadings.levelOf('H')).toBe(1);
    expect(BookmarkHeadings.levelOf('H7')).toBeNull();
    expect(BookmarkHeadings.levelOf('P')).toBeNull();
  });
});

describe('headings by size', () => {
  it('take the size most characters are set at as the body', () => {
    expect(
      BookmarkHeadings.bodySize(
        new Map([
          [12, 900],
          [20, 30],
          [12.1, 10],
        ]),
      ),
    ).toBe(12);
    expect(BookmarkHeadings.bodySize(new Map())).toBeNull();
  });

  it('are blocks set at least the ratio larger, of two lines at most, with a letter', () => {
    const found = BookmarkHeadings.bySize(
      [
        block('Title', 24),
        block('Part', 18),
        block('Section', 14),
        block('Just larger', 13),
        block('A long paragraph', 18, 3),
        block('42', 24),
        block('Body', 12),
      ],
      12,
    );
    expect(found.map(({ title, level }) => [title, level])).toEqual([
      ['Title', 1],
      ['Part', 2],
      ['Section', 3],
    ]);
    expect(BookmarkHeadings.bySize([block('Title', 24)], null)).toEqual([]);
  });

  it('level the seventh size and smaller as 6', () => {
    const sizes = [40, 36, 32, 28, 24, 20, 16];
    const found = BookmarkHeadings.bySize(
      sizes.map((size) => block(`At ${size}`, size)),
      12,
    );
    expect(found.map(({ level }) => level)).toEqual([1, 2, 3, 4, 5, 6, 6]);
  });

  it('list at most the most, and say there were more', () => {
    const many: HeadingFound[] = Array.from({ length: PDF_HEADINGS_MAX + 1 }, () => ({
      page: 0,
      title: 'H',
      level: 1,
      top: null,
    }));
    const listed = BookmarkHeadings.listed('tags', many);
    expect(listed.headings).toHaveLength(PDF_HEADINGS_MAX);
    expect(listed.cut).toBe(true);
    expect(BookmarkHeadings.listed('sizes', [])).toEqual({
      source: 'none',
      headings: [],
      cut: false,
    });
  });
});

describe('the bookmarks a choice makes', () => {
  const pages = [PageName.ofObject(3), PageName.ofObject(4)];
  const heading = (title: string, level: HeadingFound['level'], page = 0): HeadingFound => ({
    page,
    title,
    level,
    top: 700,
  });

  it('nest each under the last chosen of a smaller level, after the bookmarks there are', () => {
    let next = 0;
    const first = Bookmarks.lastRank(
      [{ id: 'o:9', title: 'Cover', depth: 0, target: null }],
      new Map(),
      null,
    );
    const made = BookmarkHeadings.bookmarks(
      [
        heading('Introduction', 1),
        heading('Background', 3),
        heading('Scope', 2),
        heading('Method', 1, 1),
      ],
      pages,
      first,
      () => `n:${(next += 1)}` as const,
    );
    expect(made.map(({ id, entry }) => [id, entry.title, entry.parent])).toEqual([
      ['n:1', 'Introduction', null],
      ['n:2', 'Background', 'n:1'],
      ['n:3', 'Scope', 'n:1'],
      ['n:4', 'Method', null],
    ]);
    expect(made[0]!.entry.rank).toBe(first);
    expect(made[3]!.entry.to).toEqual({ page: pages[1], top: 700, zoom: null });
    const shown = Bookmarks.shown(
      [{ id: 'o:9', title: 'Cover', depth: 0, target: null }],
      new Map(made.map(({ id, entry }) => [id, entry])),
    );
    expect(shown.map(({ title, depth }) => [title, depth])).toEqual([
      ['Cover', 0],
      ['Introduction', 0],
      ['Background', 1],
      ['Scope', 1],
      ['Method', 0],
    ]);
    expect(PageOrder.parseRank(made[2]!.entry.rank)).toBeDefined();
  });

  it('leave out a heading on a page that is no longer there', () => {
    expect(BookmarkHeadings.bookmarks([heading('Gone', 1, 5)], pages, 'a0')).toEqual([]);
  });
});
