// A PDF document's page order (docs/specs/035-pdf-documents/live-editing-and-storage.md "The layout": The page order;
// organising-pages.md "Together"): every page stands at a rank, a page of the stored file at its own rank, the rank of
// its place in the stored file, until its `pages` entry holds one; pages show lowest rank first, at equal ranks by page
// name. A deleted page stands nowhere. And the ranks a move gives: between the pages either side of where the moved
// pages land, several in their own order. Pure; ranks are a plan item's (`@livedoc/items`).
import { compareRank, isValidRank, rankBetween } from '@livedoc/items';
import type { PageName } from './page-name';

/** What a page's entry says of where it stands. */
export type PagePlace = {
  readonly rank?: string;
  readonly deleted?: true;
  /** The display name of who deleted it, where the entry says (organising-pages.md "Together"). */
  readonly deletedBy?: string;
};

/** A page as the order reckons it: its name and the rank it stands at. */
export type RankedPage = { readonly name: PageName; readonly rank: string };

// The digits a place in the stored file is written in: four base-36 digits hold 1,679,616 places, past
// `PDF_MAX_PAGES`. The tail `i` (the middle digit) leaves room below and above every own rank, and never ends in 0.
const DIGITS = 4;
const TAIL = 'i';

const byRank = (a: RankedPage, b: RankedPage): number =>
  compareRank(a.rank, b.rank) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

export const PageOrder = {
  /** The rank of the stored file's page at `index`, until it is moved. */
  ownRank: (index: number): string => index.toString(36).padStart(DIGITS, '0') + TAIL,

  /** An entry's `rank`: undefined where it has none or what it holds is no rank. */
  parseRank: (value: unknown): string | undefined => (isValidRank(value) ? value : undefined),

  /**
   * The pages in order, each at its rank: the stored file's, by name in their order there, then those inserted, each
   * placed by its entry; a deleted page left out, and an inserted page without a rank too. Where every page is
   * deleted, the first of them stands (organising-pages.md "Together"): a PDF keeps at least one page.
   */
  ranked: (stored: readonly PageName[], places: ReadonlyMap<PageName, PagePlace>): RankedPage[] => {
    const ranked: RankedPage[] = [];
    const deleted: RankedPage[] = [];
    const named = new Set(stored);
    stored.forEach((name, index) => {
      const place = places.get(name);
      (place?.deleted ? deleted : ranked).push({
        name,
        rank: place?.rank ?? PageOrder.ownRank(index),
      });
    });
    for (const [name, place] of places)
      if (!named.has(name) && place.rank)
        (place.deleted ? deleted : ranked).push({ name, rank: place.rank });
    if (ranked.length === 0 && deleted.length > 0) return [deleted.sort(byRank)[0]!];
    return ranked.sort(byRank);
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
} as const;
