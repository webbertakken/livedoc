// A PDF document's page order (docs/specs/035-pdf-documents/live-editing-and-storage.md "The layout": The page order;
// organising-pages.md "Together"): every page stands at a rank, a page of the stored file at its own rank, the rank of
// its place in the stored file, until its `pages` entry holds one; pages show lowest rank first, at equal ranks by page
// name. A deleted page stands nowhere. And the ranks a move gives: between the pages either side of where the moved
// pages land, several in their own order. Pure; ranks are a plan item's (`@livedoc/items`).
import { compareRank, isValidRank, rankBetween } from '@livedoc/items';
import { PDF_NAME_MAX_CHARS } from './limits';
import type { PageName } from './page-name';
import type { PageSource } from './page-source';

/** What a page's entry says of where it stands. */
export type PagePlace = {
  readonly rank?: string;
  readonly deleted?: true;
  /** The display name of who deleted it, where the entry says (organising-pages.md "Together"). */
  readonly deletedBy?: string;
  /** Where an inserted page came from (live-editing-and-storage.md "The layout": An inserted page). */
  readonly from?: PageSource;
  /** The number a copy's field copies take (organising-pages.md "Moving and duplicating"). */
  readonly copy?: number;
  /** The title the bookmarks of the file a page comes from are put under (organising-pages.md "Inserting"). */
  readonly bookmark?: string;
};

/** A title an inserted file's bookmarks may be put under: 1 to PDF_NAME_MAX_CHARS characters, not all spaces. */
export const isBookmarkTitle = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= PDF_NAME_MAX_CHARS;

/**
 * An inserted page as the file is written with it: its name, its source, its field copies' number, and the title its
 * file's bookmarks are put under where it asks for them.
 */
export type InsertedPage = {
  readonly name: PageName;
  readonly from: PageSource;
  readonly copy?: number;
  readonly bookmark?: string;
};

/** A page as the order reckons it: its name and the rank it stands at. */
export type RankedPage = { readonly name: PageName; readonly rank: string };

// The digits a place in the stored file is written in: four base-36 digits hold 1,679,616 places, past
// `PDF_MAX_PAGES`. The tail `i` (the middle digit) leaves room below and above every own rank, and never ends in 0.
const DIGITS = 4;
const TAIL = 'i';

/**
 * The inserted pages that come from somewhere: each whose `from` leads, through copies of copies, to a stored page or
 * a size, never round to itself. One walk a page at most: what a walk learns of the pages it passes is kept.
 */
function leading(
  stored: ReadonlySet<PageName>,
  places: ReadonlyMap<PageName, PagePlace>,
): Set<PageName> {
  const known = new Map<PageName, boolean>();
  for (const name of places.keys()) {
    if (stored.has(name)) continue;
    const path: PageName[] = [];
    const onPath = new Set<PageName>();
    let at: PageName = name;
    let leads = false;
    for (;;) {
      const already = known.get(at);
      if (already !== undefined) {
        leads = already;
        break;
      }
      const from = places.get(at)?.from;
      if (!from || onPath.has(at)) break;
      path.push(at);
      onPath.add(at);
      if (!('page' in from) || stored.has(from.page)) {
        leads = true;
        break;
      }
      at = from.page;
    }
    for (const passed of path) known.set(passed, leads);
  }
  return new Set([...known].flatMap(([name, leads]) => (leads ? [name] : [])));
}

const byRank = (a: RankedPage, b: RankedPage): number =>
  compareRank(a.rank, b.rank) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

export const PageOrder = {
  /** The rank of the stored file's page at `index`, until it is moved. */
  ownRank: (index: number): string => index.toString(36).padStart(DIGITS, '0') + TAIL,

  /** An entry's `rank`: undefined where it has none or what it holds is no rank. */
  parseRank: (value: unknown): string | undefined => (isValidRank(value) ? value : undefined),

  /**
   * The pages in order, each at its rank: the stored file's, by name in their order there, then those inserted, each
   * placed by its entry; a deleted page left out, and an inserted page without a rank or a source too. Where every page is
   * deleted, the first of them stands (organising-pages.md "Together"): a PDF keeps at least one page.
   */
  ranked: (stored: readonly PageName[], places: ReadonlyMap<PageName, PagePlace>): RankedPage[] => {
    const ranked: RankedPage[] = [];
    const deleted: RankedPage[] = [];
    const named = new Set(stored);
    const sourced = leading(named, places);
    stored.forEach((name, index) => {
      const place = places.get(name);
      (place?.deleted ? deleted : ranked).push({
        name,
        rank: place?.rank ?? PageOrder.ownRank(index),
      });
    });
    for (const [name, place] of places)
      if (place.rank && sourced.has(name))
        (place.deleted ? deleted : ranked).push({ name, rank: place.rank });
    if (ranked.length === 0 && deleted.length > 0) return [deleted.sort(byRank)[0]!];
    return ranked.sort(byRank);
  },

  /**
   * Every inserted page the file is written with, each after the page it copies: those that stand, and those deleted,
   * which stay a source for their copies; one that comes from nowhere is left out.
   */
  inserted: (
    stored: readonly PageName[],
    places: ReadonlyMap<PageName, PagePlace>,
  ): InsertedPage[] => {
    const named = new Set(stored);
    const sourced = leading(named, places);
    const out: InsertedPage[] = [];
    const placed = new Set<PageName>();
    const place = (name: PageName): void => {
      // The page and the copies it comes from not yet placed, the furthest source first.
      const chain: PageName[] = [];
      for (let at: PageName | null = name; at && !placed.has(at) && sourced.has(at);) {
        chain.push(at);
        placed.add(at);
        const from: PageSource | undefined = places.get(at)!.from;
        at = from && 'page' in from ? from.page : null;
      }
      for (const each of chain.reverse()) {
        const { from, copy, bookmark } = places.get(each)!;
        out.push({
          name: each,
          from: from!,
          ...(copy !== undefined ? { copy } : {}),
          ...(bookmark !== undefined ? { bookmark } : {}),
        });
      }
    };
    for (const [name, entry] of [...places].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      if (entry.rank && sourced.has(name)) place(name);
    return out;
  },

  /** The pages' names in order. */
  names: (stored: readonly PageName[], places: ReadonlyMap<PageName, PagePlace>): PageName[] =>
    PageOrder.ranked(stored, places).map(({ name }) => name),

  /**
   * The ranks that move the pages named `moving` to the gap `to` of `ranked` (0 before the first page, its length
   * after the last), each in the order it stands now; the pages either side keep theirs. A page that ties with the
   * page before the gap is ranked anew with the moved, so the gap opens. Empty where none moves.
   */
  moveRanks: (
    ranked: readonly RankedPage[],
    moving: readonly PageName[],
    to: number,
  ): Map<PageName, string> => {
    const chosen = new Set(moving);
    const gap = Math.min(Math.max(Math.trunc(to), 0), ranked.length);
    const picked = ranked.filter(({ name }) => chosen.has(name));
    const ranks = new Map<PageName, string>();
    if (picked.length === 0) return ranks;
    const before = ranked.slice(0, gap).filter(({ name }) => !chosen.has(name));
    const after = ranked.slice(gap).filter(({ name }) => !chosen.has(name));
    const low = before.at(-1)?.rank ?? null;
    // Pages after the gap at the rank before it stand there only by name: they move along, after the moved.
    let tied = 0;
    while (low !== null && tied < after.length && compareRank(after[tied]!.rank, low) <= 0)
      tied += 1;
    const high = after[tied]?.rank ?? null;
    let previous = low;
    for (const { name } of [...picked, ...after.slice(0, tied)]) {
      const rank = rankBetween(previous, high);
      ranks.set(name, rank);
      previous = rank;
    }
    // A page already standing where it would go keeps its rank: nothing changes for it.
    const now = ranked.filter(({ name }) => !chosen.has(name));
    now.splice(before.length, 0, ...picked);
    const unmoved =
      now.map(({ name }) => name).join(' ') === ranked.map(({ name }) => name).join(' ');
    return unmoved ? new Map<PageName, string>() : ranks;
  },

  /**
   * The ranks of `count` pages inserted at the gap `to` of `ranked` (0 before the first page, its length after the
   * last), in order, and of the pages after the gap that tie with the page before it, which move along after them.
   */
  insertRanks: (
    ranked: readonly RankedPage[],
    count: number,
    to: number,
  ): { readonly ranks: string[]; readonly moved: Map<PageName, string> } => {
    const gap = Math.min(Math.max(Math.trunc(to), 0), ranked.length);
    const low = ranked[gap - 1]?.rank ?? null;
    let tied = 0;
    while (
      low !== null &&
      gap + tied < ranked.length &&
      compareRank(ranked[gap + tied]!.rank, low) <= 0
    )
      tied += 1;
    const high = ranked[gap + tied]?.rank ?? null;
    let previous = low;
    const ranks: string[] = [];
    for (let made = 0; made < count; made += 1) {
      previous = rankBetween(previous, high);
      ranks.push(previous);
    }
    const moved = new Map<PageName, string>();
    for (const { name } of ranked.slice(gap, gap + tied)) {
      previous = rankBetween(previous, high);
      moved.set(name, previous);
    }
    return { ranks, moved };
  },

  /**
   * The ranks that stand the pages of `ranked` in the order `target` names them (organising-pages.md "Moving and
   * duplicating": Reverse order): each takes the rank of the place it lands in where no two pages tie, else its own
   * rank there; only the pages whose rank changes are named.
   */
  orderRanks: (
    ranked: readonly RankedPage[],
    target: readonly PageName[],
  ): Map<PageName, string> => {
    const slots = ranked.map(({ rank }) => rank);
    const apart = slots.every((rank, at) => at === 0 || compareRank(slots[at - 1]!, rank) < 0);
    const now = new Map(ranked.map(({ name, rank }) => [name, rank]));
    const ranks = new Map<PageName, string>();
    target.forEach((name, at) => {
      const rank = apart ? slots[at]! : PageOrder.ownRank(at);
      if (now.has(name) && now.get(name) !== rank) ranks.set(name, rank);
    });
    return ranks;
  },
} as const;
