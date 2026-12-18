// Pages turned in the file (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing"): each
// page named turned from the turn it stands at now, its own where nobody turned it, a quarter or a half, as one change
// and one undo step made at the first page turned. Marks, text and objects stand in page space, so they turn with it.
import {
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PageInfo,
  type PageName,
  type PdfChange as Change,
} from '@livedoc/pdf-documents';
import type * as Y from 'yjs';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

type Turn = PageInfo['rotation'];

/** Pages > Rotate's items, by id, and how far each turns clockwise. */
export const PDF_PAGE_TURN_ITEMS = {
  'pages-rotate-clockwise': 90,
  'pages-rotate-counterclockwise': 270,
  'pages-rotate-half-turn': 180,
} as const satisfies Record<string, Exclude<Turn, 0>>;

export type PdfPagesTurning = {
  readonly doc: Y.Doc;
  readonly undo: PdfUndo | null;
  /** Each stored page's own turn, as the file holds it. */
  readonly storedTurns: ReadonlyMap<PageName, Turn>;
};

/** Turns the pages named `by` degrees clockwise, as one step; answers how many turned, 0 where none did. */
export function turnPdfPages(
  { doc, undo, storedTurns }: PdfPagesTurning,
  names: readonly PageName[],
  by: Exclude<Turn, 0>,
): number {
  const live = PdfLiveChanges.pageTurns(doc);
  const changes = names.flatMap((name): Change[] => {
    const now = live.get(name) ?? storedTurns.get(name) ?? 0;
    const change = PdfChange.turnPage(
      name,
      PdfLiveChanges.pageEntry(doc, name),
      ((now + by) % 360) as Turn,
    );
    return change ? [change] : [];
  });
  if (changes.length === 0) return 0;
  const apply = () => PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
  const result = undo ? undo.step({ page: names[0]! }, apply) : apply();
  if (!result.ok) {
    debugLog(`[pdf] pages-refused reason=${result.refusal}`);
    return 0;
  }
  debugLog(`[pdf] pages op=rotate count=${changes.length}`);
  track('Pdf', 'Changed', 'Pages.Rotated');
  return changes.length;
}
