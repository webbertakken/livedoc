// What a split re-points in the document it leaves (docs/specs/029-sheets/migration.md "Re-pointing"), pure: a
// Dashboard slot showing a Sheet tab shows the spreadsheet; a Sheet Figure, Column Summary or Trend of a moved sheet
// names the spreadsheet, same cells; a slot drawing a chart element of a moved sheet becomes a Sheet Chart from the
// spreadsheet over the same range and type, the element leaving the tab; a form answering into a moved sheet answers
// into the spreadsheet's, which keeps the form's connection. Anything naming a sheet that did not move stays as it was.
import {
  chartTypeOf,
  readDashboard,
  type DashboardContent,
  type DashboardLayout,
  type Element,
  type Tab,
} from '@livedoc/document';
import type { WorkbookForm } from '@livedoc/sheets';

/** The split as re-pointing reads it: the spreadsheet, the sheets it holds, and the Sheet tabs that went. */
export type SplitTargets = {
  readonly spreadsheetId: string;
  readonly moved: ReadonlySet<string>;
  readonly sheetTabs: ReadonlySet<string>;
};

// A chart element drawn in a dashboard slot from a moved sheet: one with a source and no anchor in a Sheet.
function movedChart(el: Element | undefined, moved: ReadonlySet<string>) {
  if (!el || el.type !== 'shape' || !el.chartSource || el.sheetAnchor) return null;
  const type = chartTypeOf(el);
  return type && moved.has(el.chartSource.sheetId) ? { source: el.chartSource, type } : null;
}

function repointedContent(
  content: DashboardContent,
  tab: Tab,
  to: SplitTargets,
): { content: DashboardContent; drops?: string } {
  const documentId = to.spreadsheetId;
  if (content.type === 'tab' && to.sheetTabs.has(content.tabId))
    return { content: { type: 'spreadsheet', documentId } };
  if (content.type === 'sheet-metric' && !content.documentId && to.moved.has(content.sheetId))
    return { content: { ...content, documentId } };
  if (content.type === 'element') {
    const chart = movedChart(
      tab.elements.find((e) => e.id === content.elementId),
      to.moved,
    );
    if (chart)
      return {
        content: {
          type: 'sheet-chart',
          documentId,
          sheetId: chart.source.sheetId,
          range: chart.source.range,
          chartType: chart.type,
        },
        drops: content.elementId,
      };
  }
  return { content };
}

/** `tab` with its dashboard slots and form re-pointed at the spreadsheet; the same object when nothing changes. */
export function repointTab(tab: Tab, to: SplitTargets): Tab {
  let next = tab;
  const layout = tab.kind === 'dashboard' ? readDashboard(tab.dashboard) : null;
  if (layout) {
    const drops = new Set<string>();
    let changed = false;
    const rows = layout.rows.map((row) => ({
      ...row,
      slots: row.slots.map((slot) => {
        if (!slot.content) return slot;
        const out = repointedContent(slot.content, tab, to);
        if (out.content === slot.content) return slot;
        changed = true;
        if (out.drops) drops.add(out.drops);
        return { ...slot, content: out.content };
      }),
    }));
    if (changed) {
      const dashboard: DashboardLayout = { ...layout, rows };
      next = { ...next, dashboard, elements: next.elements.filter((e) => !drops.has(e.id)) };
    }
  }
  const sheet = tab.form?.sheet;
  if (tab.form && sheet && sheet.documentId === undefined && to.moved.has(sheet.sheetId))
    next = {
      ...next,
      form: { ...tab.form, sheet: { documentId: to.spreadsheetId, sheetId: sheet.sheetId } },
    };
  return next;
}

/** The connections the spreadsheet keeps: each of the document's forms answering into a moved sheet. */
export function splitFormConnections(
  tabs: readonly Tab[],
  documentId: string,
  moved: ReadonlySet<string>,
): WorkbookForm[] {
  return tabs.flatMap((tab) => {
    const sheet = tab.form?.sheet;
    return sheet && sheet.documentId === undefined && moved.has(sheet.sheetId)
      ? [{ documentId, tabId: tab.id, sheetId: sheet.sheetId }]
      : [];
  });
}

/** What still names a moved sheet or a Sheet tab that went in the document's own terms, or null: `check=repoint`. */
export function staleReference(tab: Tab, to: SplitTargets): string | null {
  const layout = tab.kind === 'dashboard' ? readDashboard(tab.dashboard) : null;
  for (const slot of layout?.rows.flatMap((r) => r.slots) ?? []) {
    const c = slot.content;
    if (!c) continue;
    if (c.type === 'tab' && to.sheetTabs.has(c.tabId)) return `slot=${slot.id}`;
    if (c.type === 'sheet-metric' && !c.documentId && to.moved.has(c.sheetId))
      return `slot=${slot.id}`;
    if (
      c.type === 'element' &&
      movedChart(
        tab.elements.find((e) => e.id === c.elementId),
        to.moved,
      )
    )
      return `slot=${slot.id}`;
  }
  const sheet = tab.form?.sheet;
  if (sheet && sheet.documentId === undefined && to.moved.has(sheet.sheetId))
    return `form=${tab.id}`;
  return null;
}
