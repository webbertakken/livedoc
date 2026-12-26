// Who else can open a tab (docs/specs/006-document/tab-document-many-to-many.md): the sentences the Share dialog's
// status line and the visibility legend add when a tab of the document is also in another one that somebody else can
// open, so "only you" is never said of what others read.

import type { SharedTabReach } from '@livedoc/api-schema';

// Past this many the rest are counted: the dialog and the legend are glances, not lists.
export const REACH_LINES_MAX = 3;

function audience({ teamName, link }: SharedTabReach): string {
  const team = teamName === null ? null : `every member of ${teamName}`;
  if (team && link) return `${team} and anyone with a link to it`;
  return team ?? 'anyone with a link to it';
}

/** One sentence per place, the first few, then how many more there are. */
export function reachLines(reach: readonly SharedTabReach[]): string[] {
  const lines = reach
    .slice(0, REACH_LINES_MAX)
    .map((r) => `"${r.tabName}" is also in "${r.documentName}", which ${audience(r)} can open.`);
  const more = reach.length - REACH_LINES_MAX;
  if (more > 0) lines.push(`And ${more} more like ${more === 1 ? 'this' : 'these'}.`);
  return lines;
}

/** What "only you" leaves out: the end of a private document's sentence; empty when nothing is. */
export function reachException(reach: readonly SharedTabReach[]): string {
  const tabs = new Set(reach.map((r) => r.tabId)).size;
  if (tabs === 0) return '';
  return tabs === 1 ? ', except for the tab below' : ', except for the tabs below';
}
