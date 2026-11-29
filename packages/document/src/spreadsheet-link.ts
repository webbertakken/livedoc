// How a document links a spreadsheet made for it (docs/specs/029-sheets/plan-links.md "Starts and tours"): on a
// Dashboard its slot (the one asked for, else the first empty one, else a new row's) becomes a Spreadsheet slot; an
// empty tab becomes a Dashboard of one row filling the page holding it; a tab with something on it keeps it and a new
// such Dashboard follows it. One rule for the editor's starts and the api's (docs/specs/029-sheets/templates.md
// "Agents elsewhere"). Pure: the caller makes the spreadsheet and commits.
import {
  addDashboardRow,
  DASHBOARD_ROW_H_DEFAULT,
  readDashboard,
  setDashboardContent,
  type DashboardLayout,
} from './dashboard';
import type { Tab } from './index';
import { insertTabsAfter, newTabSeed } from './tab-followers';
import { isDefaultTabName } from './tab-names';

/** Where a new spreadsheet is linked: a tab, and on a Dashboard the slot it was put in (null: the first empty one). */
export type SpreadsheetAt = { tabId: string; slotId?: string | null };

/** The tabs once linked, and the tab to show (a new Dashboard opens; otherwise the tab it was made on). */
export type SpreadsheetLinked = { tabs: Tab[]; open: string; madeDashboard: boolean };

/**
 * A new spreadsheet's name: the tab's own name when someone gave it one (a Dashboard's name names the dashboard, not
 * what goes in a slot), else `otherwise` (a template's name, or an untitled one's).
 */
export function spreadsheetNameFromTab(tab: Tab | undefined, otherwise: string): string {
  const own = tab && !isDefaultTabName(tab.name) && tab.kind !== 'dashboard' ? tab.name.trim() : '';
  return own || otherwise;
}

/** One row filling the page, its one slot the spreadsheet (plan-tabs.md "A row that fills the page"). */
export function spreadsheetDashboard(documentId: string, newId: () => string): DashboardLayout {
  return {
    rows: [
      {
        id: newId(),
        height: DASHBOARD_ROW_H_DEFAULT,
        fill: true,
        slots: [{ id: newId(), span: 12, content: { type: 'spreadsheet', documentId } }],
      },
    ],
  };
}

// `layout`'s slot `at` (else its first empty one, else a new row's) holding the spreadsheet; null when none can.
function slotLinked(
  layout: DashboardLayout,
  at: SpreadsheetAt,
  documentId: string,
  newId: () => string,
): DashboardLayout | null {
  let next = layout;
  const slots = () => next.rows.flatMap((r) => r.slots);
  let target = slots().find((s) => s.id === at.slotId)?.id ?? slots().find((s) => !s.content)?.id;
  if (!target) {
    next = addDashboardRow(next, newId);
    target = slots().find((s) => !s.content)?.id;
  }
  return target ? setDashboardContent(next, target, { type: 'spreadsheet', documentId }) : null;
}

/** `tabs` with the spreadsheet linked at `at`, or null when that tab is gone or locked. */
export function linkSpreadsheet(
  tabs: readonly Tab[],
  at: SpreadsheetAt,
  made: { documentId: string; name: string },
  newId: () => string,
): SpreadsheetLinked | null {
  const tab = tabs.find((t) => t.id === at.tabId);
  if (!tab || tab.locked) return null;
  const replace = (next: Tab) => tabs.map((t) => (t.id === tab.id ? next : t));
  const layout = tab.kind === 'dashboard' ? readDashboard(tab.dashboard) : null;
  if (layout && layout.rows.length > 0) {
    const linked = slotLinked(layout, at, made.documentId, newId);
    if (!linked) return null;
    // A slot that drew one of the Dashboard's own elements no longer holds it.
    const held = layout.rows.flatMap((r) => r.slots).find((s) => s.id === at.slotId)?.content;
    const drop = held?.type === 'element' ? held.elementId : null;
    const elements = drop ? tab.elements.filter((e) => e.id !== drop) : tab.elements;
    return {
      tabs: replace({ ...tab, elements, dashboard: linked }),
      open: tab.id,
      madeDashboard: false,
    };
  }
  const dashboard = spreadsheetDashboard(made.documentId, newId);
  if (tab.elements.length === 0) {
    const next: Tab = {
      ...tab,
      name: isDefaultTabName(tab.name) ? made.name : tab.name,
      kind: 'dashboard',
      opensIn: 'plan',
      dashboard,
    };
    return { tabs: replace(next), open: tab.id, madeDashboard: true };
  }
  const follower: Tab = {
    ...newTabSeed(tab),
    id: newId(),
    name: made.name,
    elements: [],
    kind: 'dashboard',
    opensIn: 'plan',
    dashboard,
  };
  return {
    tabs: insertTabsAfter(tabs, tab.id, [follower]),
    open: follower.id,
    madeDashboard: true,
  };
}
