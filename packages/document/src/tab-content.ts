// Whether a tab holds content, by the empty document clean-up's test (docs/specs/013-workspace/empty-document-cleanup.md
// "Which documents"): an element, an article, a form, a stored file, a board's About or a filled dashboard slot. Nothing else counts: a
// name, a tab's settings or a lock never do. The document's room asks the same of a stored tab in SQL
// (apps/api/src/document-room/content-summary.ts); the editor asks whether one tab may hold content, to decide whether
// deleting a document's last tab asks first (docs/specs/006-document/document-structure.md "The last tab").
import type { Tab } from './index';
import { tabKindOf, type TabKind } from './tab-kind';

// Where a kind keeps its content: on the tab, or beside it in the room (a text document's writing, a sheet's cells).
const CONTENT_KEPT: Record<TabKind, 'on the tab' | 'beside the tab'> = {
  diagram: 'on the tab',
  'event-storming': 'on the tab',
  board: 'on the tab',
  sheet: 'beside the tab',
  dashboard: 'on the tab',
  form: 'on the tab',
  'text-document': 'beside the tab',
  pdf: 'on the tab',
};

/** Whether the tab holds content, or is of a kind whose content the tab alone cannot show. */
export const tabMayHoldContent = (tab: Tab): boolean =>
  CONTENT_KEPT[tabKindOf(tab)] === 'beside the tab' || tabHoldsContent(tab);

export function tabHoldsContent(tab: Tab): boolean {
  if (tab.elements.length > 0) return true;
  if (tab.articles && Object.keys(tab.articles).length > 0) return true;
  if (tab.form) return true;
  // A stored file: a PDF document's tab is never empty.
  if (tab.blob) return true;
  // What the person says an event-storming board's domain is.
  if (tab.esAbout) return true;
  return (tab.dashboard?.rows ?? []).some((row) => row.slots.some((slot) => slot.content));
}
