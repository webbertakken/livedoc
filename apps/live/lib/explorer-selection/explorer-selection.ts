// The Explorer's one selection (docs/specs/013-workspace/explorer-selection.md "The model"): documents by id, and the
// anchor a range starts from. What is selected and still listed is what the views draw and the actions take, in list
// order; one that leaves the list leaves with it.

export type ExplorerSelection = {
  readonly ids: ReadonlySet<string>;
  /** The document a range starts from: the last one clicked or toggled alone; null for none. */
  readonly anchor: string | null;
};

const make = (ids: Iterable<string>, anchor: string | null): ExplorerSelection => ({
  ids: new Set(ids),
  anchor,
});

export const ExplorerSelection = {
  empty: (): ExplorerSelection => make([], null),
  /** Many at once (a drop's arrivals): no anchor of their own. */
  of: (ids: Iterable<string>): ExplorerSelection => make(ids, null),
  clear: (): ExplorerSelection => ExplorerSelection.empty(),
  has: (s: ExplorerSelection, id: string): boolean => s.ids.has(id),
  size: (s: ExplorerSelection): number => s.ids.size,
  ids: (s: ExplorerSelection): string[] => [...s.ids],
  /** The selected documents among `listedIds`, in their order. */
  listed: (s: ExplorerSelection, listedIds: readonly string[]): string[] =>
    listedIds.filter((id) => s.ids.has(id)),

  /** Documents that left the list let go, and the anchor with them; the same selection when none was held. */
  without: (s: ExplorerSelection, gone: Iterable<string>): ExplorerSelection => {
    const leaving = [...gone].filter((id) => s.ids.has(id));
    if (leaving.length === 0) return s;
    const ids = [...s.ids].filter((id) => !leaving.includes(id));
    return make(ids, s.anchor !== null && leaving.includes(s.anchor) ? null : s.anchor);
  },

  /** One document alone: a click. */
  only: (id: string): ExplorerSelection => make([id], id),

  /** One document in or out: Ctrl/Cmd-click, or Space. */
  toggle: (s: ExplorerSelection, id: string): ExplorerSelection => {
    const ids = new Set(s.ids);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    return make(ids, id);
  },

  /** From the anchor (else the first listed) to `id`, in list order: Shift-click, Shift+arrows. */
  range: (s: ExplorerSelection, id: string, listedIds: readonly string[]): ExplorerSelection => {
    const to = listedIds.indexOf(id);
    if (to < 0) return ExplorerSelection.only(id);
    const from = s.anchor === null ? -1 : listedIds.indexOf(s.anchor);
    const start = from < 0 ? 0 : from;
    const [low, high] = start <= to ? [start, to] : [to, start];
    return make(listedIds.slice(low, high + 1), from < 0 ? listedIds[0]! : s.anchor);
  },

  /** Every listed document: Ctrl/Cmd+A. */
  all: (s: ExplorerSelection, listedIds: readonly string[]): ExplorerSelection =>
    make(listedIds, s.anchor),
} as const;
