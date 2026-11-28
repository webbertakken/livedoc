// Plan's starts make a spreadsheet (docs/specs/029-sheets/plan-links.md "Starts and tours"): what it is named, and
// how the Plan document links it once made. On a Dashboard its slot (the one asked for, else the first empty one,
// else a new row's) becomes a Spreadsheet slot; an empty tab becomes a Dashboard of one row filling the page holding
// it; a tab with something on it keeps it and a new such Dashboard follows it. Pure: the hook makes and commits.
import {
  DASHBOARD_ROW_H_DEFAULT,
  addDashboardRow,
  isDefaultTabName,
  readDashboard,
  type DashboardLayout,
  type Tab,
} from '@livedoc/document';
import { SHEET_TEMPLATES, type SheetTemplateId } from '@livedoc/sheets';
import { UNTITLED_SPREADSHEET } from '@/lib/spreadsheet/spreadsheet-name';
import { insertTabsAfter } from '@/app/document/[id]/template-tab-set';
import { dashboardOf, withSlotContent } from './usePlanTabActions';
import { withLookOf } from './slot-elements';

/** Where a new spreadsheet is linked: a tab, and on a Dashboard the slot it was put in (null: the first empty one). */
export type SpreadsheetAt = { tabId: string; slotId?: string | null };

/** The tabs once linked, and the tab to show (a new Dashboard opens; otherwise the tab it was made on). */
export type SpreadsheetLinked = { tabs: Tab[]; open: string; madeDashboard: boolean };

export const SPREADSHEET_LINK_LOST =
  'The spreadsheet was made, but this tab can’t show it. Find it in Spreadsheets.';

/** Whether `tab` is a Dashboard with rows, which takes the spreadsheet in a slot. */
function isLaidOutDashboard(tab: Tab): boolean {
  return tab.kind === 'dashboard' && (readDashboard(tab.dashboard)?.rows.length ?? 0) > 0;
}

/**
 * A new spreadsheet's name: a template's name, or the tab's own name when someone gave it one (a Dashboard's name
 * names the dashboard, not what goes in a slot), else an untitled one's. A file names its own.
 */
export function spreadsheetNameFor(tab: Tab | undefined, template?: SheetTemplateId): string {
  const own = tab && !isDefaultTabName(tab.name) && tab.kind !== 'dashboard' ? tab.name.trim() : '';
  if (own) return own;
  return SHEET_TEMPLATES.find((t) => t.id === template)?.name ?? UNTITLED_SPREADSHEET;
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
  if (isLaidOutDashboard(tab)) {
    let layout = dashboardOf(tab);
    const slots = () => layout.rows.flatMap((r) => r.slots);
    let target = slots().find((s) => s.id === at.slotId)?.id ?? slots().find((s) => !s.content)?.id;
    if (!target) {
      layout = addDashboardRow(layout, newId);
      target = slots().find((s) => !s.content)?.id;
    }
    if (!target) return null;
    const next = withSlotContent({ ...tab, dashboard: layout }, target, {
      type: 'spreadsheet',
      documentId: made.documentId,
    });
    return { tabs: replace(next), open: tab.id, madeDashboard: false };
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
  const added: Tab = {
    id: newId(),
    name: made.name,
    elements: [],
    kind: 'dashboard',
    opensIn: 'plan',
    dashboard,
  };
  const follower = withLookOf(added, tab);
  return {
    tabs: insertTabsAfter(tabs, tab.id, [follower]),
    open: follower.id,
    madeDashboard: true,
  };
}
