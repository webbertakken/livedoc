// Bookmarks from headings (docs/specs/035-pdf-documents/document-tools.md "Making bookmarks from headings"): the
// headings of a tagged file by its heading elements; of an untagged one, the blocks of text set larger than the body,
// levelled by size; and the bookmarks a choice of them makes, nested by level after every bookmark there is. Pure.
import { rankBetween } from '@livedoc/items';
import { Bookmarks, type BookmarkEntry, type BookmarkId } from './bookmarks';
import { PDF_HEADING_SIZE_RATIO, PDF_HEADINGS_MAX, PDF_NAME_MAX_CHARS } from './limits';
import type { PageName } from './page-name';
import { PageText } from './page-text';
import type { TagElement } from './page-tags';

/** A heading's level: 1 the largest or outermost, 6 the deepest. */
export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

/** A heading found: the page it is on, by index, its words, its level, and its top in page points where known. */
export type HeadingFound = {
  readonly page: number;
  readonly title: string;
  readonly level: HeadingLevel;
  readonly top: number | null;
};

/** Where the headings came from: the file's tags, the sizes of its text, or nowhere. */
export type HeadingsSource = 'tags' | 'sizes' | 'none';

export type HeadingsRead = {
  readonly source: HeadingsSource;
  readonly headings: readonly HeadingFound[];
  /** Whether more were found than are listed (`PDF_HEADINGS_MAX`). */
  readonly cut: boolean;
};

/** A block of an untagged page's text: its words, its lines, the size most of its characters are set at, its top. */
export type SizedBlock = {
  readonly page: number;
  readonly text: string;
  readonly lines: number;
  readonly size: number;
  readonly top: number | null;
};

/** A bookmark a heading makes: its id and its whole entry. */
export type HeadingBookmark = { readonly id: BookmarkId; readonly entry: BookmarkEntry };

const LEVEL = /^H([1-6])?$/;
const LETTER = /\p{L}/u;
/** Sizes this close are one: a producer's rounding, no more. */
const SIZE_STEP = 0.5;
/** The most lines a heading by size runs to. */
const HEADING_MAX_LINES = 2;

const titleOf = (words: string): string =>
  words.replace(/\s+/g, ' ').trim().slice(0, PDF_NAME_MAX_CHARS);

const stepped = (size: number): number => Math.round(size / SIZE_STEP) * SIZE_STEP;

/** Every marked-content id under an element, in its order. */
const idsUnder = (element: TagElement): number[] =>
  element.kids.flatMap((kid) => (typeof kid === 'number' ? [kid] : idsUnder(kid)));

export const BookmarkHeadings = {
  /** A heading element's level: `H1` to `H6` by their number, `H` as 1; null for any other type. */
  levelOf: (type: string): HeadingLevel | null => {
    const match = LEVEL.exec(type);
    return match ? (Number(match[1] ?? 1) as HeadingLevel) : null;
  },

  /** A tagged page's headings, in its tags' order: each heading element's words and the top of its text. */
  ofTags: (elements: readonly TagElement[], page: PageText, index: number): HeadingFound[] => {
    const found: HeadingFound[] = [];
    const walk = (element: TagElement) => {
      const level = BookmarkHeadings.levelOf(element.type);
      if (level === null) {
        for (const kid of element.kids) if (typeof kid === 'object') walk(kid);
        return;
      }
      const ids = new Set(idsUnder(element));
      let words = '';
      let top: number | null = null;
      for (let at = 0; at < page.text.length; at += 1) {
        if (!ids.has(page.marked?.[at] ?? -1)) continue;
        words += page.text[at];
        const box = PageText.boxAt(page, at);
        if (box && box.top > box.bottom) top = Math.max(top ?? box.top, box.top);
      }
      const title = titleOf(element.actual || words);
      if (LETTER.test(title)) found.push({ page: index, title, level, top });
    };
    for (const element of elements) walk(element);
    return found;
  },

  /** The body size: the size most characters are set at, given each size's count of characters. */
  bodySize: (characters: ReadonlyMap<number, number>): number | null => {
    let best: [number, number] | null = null;
    for (const [size, count] of characters) {
      const at = stepped(size);
      if (!best || count > best[1] || (count === best[1] && at < best[0])) best = [at, count];
    }
    return best?.[0] ?? null;
  },

  /**
   * An untagged file's headings: each block set at least `PDF_HEADING_SIZE_RATIO` times the body, of at most two lines
   * and a title's length, with a letter in it; levelled by size, the largest 1, at most 6.
   */
  bySize: (blocks: readonly SizedBlock[], body: number | null): HeadingFound[] => {
    if (body === null || body <= 0) return [];
    const chosen = blocks.filter(
      (block) =>
        stepped(block.size) >= body * PDF_HEADING_SIZE_RATIO &&
        block.lines <= HEADING_MAX_LINES &&
        block.text.trim().length <= PDF_NAME_MAX_CHARS &&
        LETTER.test(block.text),
    );
    const sizes = [...new Set(chosen.map((block) => stepped(block.size)))].sort((a, b) => b - a);
    return chosen.map((block) => ({
      page: block.page,
      title: titleOf(block.text),
      level: Math.min(6, sizes.indexOf(stepped(block.size)) + 1) as HeadingLevel,
      top: block.top,
    }));
  },

  /** What is listed: at most `PDF_HEADINGS_MAX`, and whether more were found. */
  listed: (source: HeadingsSource, found: readonly HeadingFound[]): HeadingsRead => ({
    source: found.length === 0 ? 'none' : source,
    headings: found.slice(0, PDF_HEADINGS_MAX),
    cut: found.length > PDF_HEADINGS_MAX,
  }),

  /**
   * The bookmarks a choice of headings makes: after every bookmark at the top level, the first at `first` (the rank
   * `Bookmarks.lastRank` gives there), each under the last chosen before it of a smaller level, titled by its words and leading to its page at its top.
   */
  bookmarks: (
    chosen: readonly HeadingFound[],
    pages: readonly PageName[],
    first: string,
    fresh: () => BookmarkId = Bookmarks.fresh,
  ): HeadingBookmark[] => {
    const made: HeadingBookmark[] = [];
    const lastRank = new Map<BookmarkId | null, string>();
    const open: { level: HeadingLevel; id: BookmarkId }[] = [];
    for (const heading of chosen) {
      const page = pages[heading.page];
      if (!page) continue;
      while (open.length > 0 && open.at(-1)!.level >= heading.level) open.pop();
      const parent = open.at(-1)?.id ?? null;
      const before = lastRank.get(parent);
      const rank =
        before !== undefined
          ? rankBetween(before, null)
          : parent === null
            ? first
            : rankBetween(null, null);
      const id = fresh();
      lastRank.set(parent, rank);
      open.push({ level: heading.level, id });
      made.push({
        id,
        entry: { title: heading.title, parent, rank, to: { page, top: heading.top, zoom: null } },
      });
    }
    return made;
  },
} as const;
