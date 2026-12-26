// What a document in This Browser says of itself (docs/specs/006-document/offline-mode.md "This Browser pill", "What
// WebKit deletes"): one sentence for the pill, the badge and its legend, the save status and the Explorer's marks.
import type { DeletingBrowser } from '@/lib/browser-storage/unvisited-deletion';

export const THIS_BROWSER_LABEL = 'This Browser';

const LIVES_HERE = "Lives only in this browser. Clearing this browser's site data deletes it.";

/** What the browser does with a document it is not visited for; empty where it stays. */
export function unvisitedDeletionWords(
  browser: DeletingBrowser | null,
  what: 'it' | 'them' = 'it',
): string {
  return browser ? `${browser} also deletes ${what} after seven days without a visit.` : '';
}

export function thisBrowserDescription(browser: DeletingBrowser | null): string {
  if (!browser) return LIVES_HERE;
  return `${LIVES_HERE} ${unvisitedDeletionWords(browser)} Sync Document keeps it on LiveDoc.`;
}
