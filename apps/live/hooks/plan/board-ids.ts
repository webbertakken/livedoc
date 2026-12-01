import type { Tab } from '@livedoc/document';

// The boards among what a delete takes on one tab (docs/specs/026-plan/plan-board.md "Deleting a board"). Light, so the
// core can tell whether a delete needs the Plan part's question at all.
export function boardIdsAmong(
  tabs: readonly Tab[],
  tabId: string,
  targetIds: ReadonlySet<string>,
): string[] {
  const tab = tabs.find((t) => t.id === tabId);
  return (tab?.elements ?? [])
    .filter((el) => targetIds.has(el.id) && el.type === 'shape' && el.shape === 'plan-board')
    .map((el) => el.id);
}
