// A companion template's spreadsheet, waiting for the editor (docs/specs/029-sheets/templates.md "A companion template
// in the editor and New Document", D524): New Document makes the drawing and leaves its template kind here under the
// drawing's tab; once that tab is open the editor makes the spreadsheet and links it (PendingCompanionSpreadsheet).
import { pendingTabStarts } from './pending-tab-start';

const companions = pendingTabStarts('pending-companion-spreadsheet');

export function markPendingCompanionSpreadsheet(tabId: string, templateKind: string): void {
  companions.mark(tabId, templateKind);
}

/** The companion template's kind waiting for `tabId`, taken (so it is made once), or null. */
export function takePendingCompanionSpreadsheet(tabId: string): string | null {
  return companions.take(tabId);
}

/** Whether a companion spreadsheet waits for `tabId`, without taking it. */
export function hasPendingCompanionSpreadsheet(tabId: string): boolean {
  return companions.has(tabId);
}
