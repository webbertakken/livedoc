// A form template's starter, waiting for the editor (docs/specs/030-forms/forms.md "Starting a form"): /new makes the
// document with an empty Plan tab and leaves the starter here under the tab's id; the editor starts the form on that tab
// once it can (PendingFormStart).
import type { StarterId } from '@livedoc/forms';
import { pendingTabStarts } from './pending-tab-start';

const starts = pendingTabStarts('pending-form-start');

export function markPendingFormStart(tabId: string, starter: StarterId): void {
  starts.mark(tabId, starter);
}

/** The starter waiting for `tabId`, taken (so it starts once), or null. */
export function takePendingFormStart(tabId: string): StarterId | null {
  // An id no starter has starts Blank (formStarter); the forms package stays out of the page's first load.
  return starts.take(tabId) as StarterId | null;
}

/** Whether a starter waits for `tabId`, without taking it. */
export function hasPendingFormStart(tabId: string): boolean {
  return starts.has(tabId);
}
