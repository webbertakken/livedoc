// The Explorer's one selection (docs/specs/013-workspace/explorer-selection.md "The model"): documents by id. What is
// selected and still listed is what the views draw and the actions take, in list order; one that leaves the list
// leaves with it.

export type ExplorerSelection = { readonly ids: ReadonlySet<string> };

export const ExplorerSelection = {
  empty: (): ExplorerSelection => ({ ids: new Set() }),
  of: (ids: Iterable<string>): ExplorerSelection => ({ ids: new Set(ids) }),
  clear: (): ExplorerSelection => ExplorerSelection.empty(),
  has: (s: ExplorerSelection, id: string): boolean => s.ids.has(id),
  size: (s: ExplorerSelection): number => s.ids.size,
  ids: (s: ExplorerSelection): string[] => [...s.ids],
  /** The selected documents among `listedIds`, in their order. */
  listed: (s: ExplorerSelection, listedIds: readonly string[]): string[] =>
    listedIds.filter((id) => s.ids.has(id)),
} as const;
