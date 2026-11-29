// What a tab is, as a changeset records it (docs/specs/024-agents/agent-changesets.md "Revert"): its kind, its mode and
// its Dashboard's layout, the fields beside its elements that a spreadsheet template landing changes. Recorded as found
// and as left, so the change is written and relayed though no element changes, and its revert puts them back.
import type { Tab } from '@livedoc/document';

const SHAPE_FIELDS = ['kind', 'opensIn', 'dashboard'] as const;

export type TabShape = Partial<Pick<Tab, (typeof SHAPE_FIELDS)[number]>>;

/** The shape a changeset found (none for a tab it created) and left. */
export type TabShapeChange = { before: TabShape; after: TabShape };

/** `tab`'s shape; none for no tab. */
export function tabShapeOf(tab: Tab | null): TabShape {
  const shape: TabShape = {};
  if (!tab) return shape;
  for (const field of SHAPE_FIELDS) {
    if (tab[field] !== undefined) Object.assign(shape, { [field]: tab[field] });
  }
  return shape;
}

/** Whether two shapes are the same. */
export function sameShape(a: TabShape, b: TabShape): boolean {
  return SHAPE_FIELDS.every((field) => JSON.stringify(a[field]) === JSON.stringify(b[field]));
}

/** The change from `stored` (null: a tab created) to `next`, or null when its shape is the same. */
export function tabShapeChange(stored: Tab | null, next: Tab): TabShapeChange | null {
  const before = tabShapeOf(stored);
  const after = tabShapeOf(next);
  return sameShape(before, after) ? null : { before, after };
}

/** `tab` with `shape` in place of its own. */
export function withTabShape(tab: Tab, shape: TabShape): Tab {
  const { kind: _kind, opensIn: _opensIn, dashboard: _dashboard, ...rest } = tab;
  return { ...rest, ...shape };
}
