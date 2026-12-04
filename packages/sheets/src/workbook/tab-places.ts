// Where a spreadsheet's sheet tabs land as they are put in (docs/specs/029-sheets/spreadsheet.md "Sheets in the sheet
// bar"): a new tab's place among the tabs, and where a tab taken out goes back. Pure; shared by the sheet bar and File ›
// Import's sheets (files/sheets-import.ts).

type Tabbed = { id: string };

/** `tabs` with `tab` after the tab `after` (first when null, last when `after` is not among them). */
export function tabsWithInserted<T extends Tabbed>(
  tabs: readonly T[],
  tab: T,
  after: string | null,
): T[] {
  const without = tabs.filter((t) => t.id !== tab.id);
  if (after === null) return [tab, ...without];
  const at = without.findIndex((t) => t.id === after);
  return at < 0 ? [...without, tab] : [...without.slice(0, at + 1), tab, ...without.slice(at + 1)];
}

/** The tab to go back after: the nearest of `earlier` still among `tabs`, null (first) when none is. */
export function landingAfter(tabs: readonly Tabbed[], earlier: readonly string[]): string | null {
  const here = new Set(tabs.map((t) => t.id));
  for (let i = earlier.length - 1; i >= 0; i--) if (here.has(earlier[i]!)) return earlier[i]!;
  return null;
}
