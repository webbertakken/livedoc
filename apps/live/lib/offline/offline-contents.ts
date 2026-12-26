// Whether an offline record holds something of the person's (docs/specs/006-document/offline-mode.md "Durability
// honesty"), told without reading a live state: a text document's writing is its state, a PDF tab is its file.
import { drawnCount, tabKindOf, type Tab } from '@livedoc/document';
import type { OfflineDocumentRecord } from './offline-store';

type BesideTabs = Partial<Omit<OfflineDocumentRecord, 'tabs'>>;

export function tabHoldsSomething(rec: BesideTabs, tab: Tab): boolean {
  const kind = tabKindOf(tab);
  if (kind === 'pdf') return true;
  if (kind === 'text-document')
    return rec.textDocuments?.some((text) => text.tabId === tab.id) ?? false;
  return drawnCount(tab) > 0;
}

/** Whether a document, with the tabs at hand, is more than empty pages. */
export function holdsSomething(rec: BesideTabs, tabs: readonly Tab[]): boolean {
  return (
    tabs.some((tab) => tabHoldsSomething(rec, tab)) ||
    Boolean(rec.textDocuments?.length) ||
    Boolean(rec.pdfDocuments?.length) ||
    Boolean(rec.items?.length) ||
    Boolean(rec.sheets?.some((sheet) => sheet.cells.length > 0))
  );
}
