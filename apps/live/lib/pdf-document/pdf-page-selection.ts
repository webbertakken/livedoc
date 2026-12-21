// The organise view's selection (docs/specs/035-pdf-documents/organising-pages.md "The organise view"): pages held by
// name, so a selected page stays selected wherever it moves; read in the live order, a page no longer shown left out.
// A press selects its page alone, ⇧ the run from the anchor (the page pressed last), ⌘ adds or takes away one; a box
// selects what it touches, added where ⇧ or ⌘ is held; ⌘A all. Pure.
import type { PageName } from '@livedoc/pdf-documents';

export type PageSelection = {
  readonly chosen: ReadonlySet<PageName>;
  /** The page a ⇧ run starts from: the page pressed last without ⇧. */
  readonly anchor: PageName | null;
};

/** How a press was made: ⇧ extends to a run, ⌘ adds or takes away one page. */
export type PagePress = { readonly extend?: boolean; readonly toggle?: boolean };

const empty: PageSelection = { chosen: new Set(), anchor: null };

const pick = (names: Iterable<PageName>, anchor: PageName | null = null): PageSelection => {
  const chosen = new Set(names);
  return { chosen, anchor: anchor ?? chosen.values().next().value ?? null };
};

const only = (name: PageName): PageSelection => pick([name], name);

/** The run of `order` from `anchor` (the first page where it is gone) to `name`, either way. */
const run = (order: readonly PageName[], anchor: PageName | null, name: PageName) => {
  const to = order.indexOf(name);
  const found = anchor ? order.indexOf(anchor) : -1;
  const from = found < 0 ? 0 : found;
  return order.slice(Math.min(from, to), Math.max(from, to) + 1);
};

export const PageSelection = {
  empty,
  only,
  pick,

  press: (
    selection: PageSelection,
    order: readonly PageName[],
    name: PageName,
    { extend = false, toggle = false }: PagePress,
  ): PageSelection => {
    if (extend) {
      const anchor = selection.anchor && order.includes(selection.anchor) ? selection.anchor : null;
      return pick(run(order, anchor, name), anchor ?? order[0] ?? name);
    }
    if (toggle) {
      const chosen = new Set(selection.chosen);
      if (chosen.has(name)) chosen.delete(name);
      else chosen.add(name);
      return { chosen, anchor: name };
    }
    return only(name);
  },

  all: (order: readonly PageName[]): PageSelection => pick(order, order[0] ?? null),

  /** The pages a box touches: alone, or `adding` them to the selection. */
  box: (selection: PageSelection, touched: readonly PageName[], adding: boolean): PageSelection =>
    adding
      ? pick([...selection.chosen, ...touched], selection.anchor ?? touched[0] ?? null)
      : pick(touched),

  has: (selection: PageSelection, name: PageName): boolean => selection.chosen.has(name),

  /** The pages selected that are shown, in the live order. */
  inOrder: (selection: PageSelection, order: readonly PageName[]): PageName[] =>
    order.filter((name) => selection.chosen.has(name)),
} as const;
