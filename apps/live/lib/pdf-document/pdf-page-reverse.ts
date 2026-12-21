// Pages put in reverse order (docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating": Reverse
// order): the pages named take one another's places, the last where the first stood, as one change and one undo step;
// every other page stays where it is. Only the pages whose rank changes are written; page label ranges stay at their
// places.
import {
  PageOrder,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PageName,
  type PdfChange as Change,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { PdfPagesMoving } from './pdf-page-move';
import { passPdfLabelsOn } from './pdf-page-labels';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** Reverses the order of the pages named that are shown, as one step; answers how many changed place, 0 where none. */
export function reversePdfPages(
  { doc, undo, storedPages }: Omit<PdfPagesMoving, 'pages'>,
  reversing: readonly PageName[],
): number {
  const named = new Set(reversing);
  // The live order as the changes hold it now, which the pages shown follow.
  const ranked = PageOrder.ranked(storedPages, PdfLiveChanges.pagePlaces(doc));
  const picked = ranked.filter(({ name }) => named.has(name)).map(({ name }) => name);
  if (picked.length < 2) return 0;
  const backwards = [...picked].reverse();
  let next = 0;
  const target = ranked.map(({ name }) => (named.has(name) ? backwards[next++]! : name));
  const changes = [...PageOrder.orderRanks(ranked, target)].flatMap(([page, rank]): Change[] => {
    const change = PdfChange.movePage(page, PdfLiveChanges.pageEntry(doc, page), rank);
    return change ? [change] : [];
  });
  if (changes.length === 0) return 0;
  const before = ranked.map(({ name }) => name);
  const apply = () => {
    const made = PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
    if (made.ok) passPdfLabelsOn(doc, before, target, picked, 'reverse');
    return made;
  };
  const result = undo ? undo.step({ page: picked[0]! }, apply) : apply();
  if (!result.ok) {
    debugLog(`[pdf] pages-refused reason=${result.refusal}`);
    return 0;
  }
  debugLog(`[pdf] pages op=reverse count=${picked.length}`);
  track('Pdf', 'Changed', 'Pages.Reversed');
  return picked.length;
}
