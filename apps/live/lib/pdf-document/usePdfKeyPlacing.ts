'use client';

// Placing by keyboard (docs/specs/035-pdf-documents/accessibility.md "Keyboard alone"): Enter on the pages, with a
// tool in hand that places by a press, places at the centre of the page in view, as no text caret is built. Each drawn
// page offers its placer; a mark made is selected with Select in hand, the page focusing its control once it shows.
// Insert text waits for the text caret; Enter on a control keeps its own meaning.
import { useCallback, useMemo, useState, type KeyboardEvent } from 'react';
import { debugLog } from '@/lib/debug-log';
import { isFillTool } from './pdf-fill-pick';
import type { PdfPageTool } from './usePdfMarkTools';

/** A drawn page's placing at its centre: the id of the mark made, or null; itself null where the page is not drawn. */
export type PdfPagePlacer = () => Promise<string | null> | null;

/** A mark placed by keyboard, for its page to focus once it shows with Select in hand. */
export type PdfKeyPlaced = { readonly page: number; readonly id: string };

/** What each page does with keyboard placing: offers its placer, tells of a mark made, focuses it. */
export type PdfPageKeyPlacing = {
  readonly register: (index: number, placer: PdfPagePlacer | null) => void;
  readonly placed: (index: number, id: string) => void;
  readonly focusing: PdfKeyPlaced | null;
  readonly focused: () => void;
};

const PLACING_TOOLS: ReadonlySet<PdfPageTool> = new Set([
  'stamp',
  'sign',
  'note',
  'pinned',
  'text',
  'callout',
]);

/** Whether the tool places by a single press, so Enter places it: never Insert text, whose place is in the text. */
export const placesByKey = (tool: PdfPageTool): boolean =>
  PLACING_TOOLS.has(tool) || isFillTool(tool);

export function usePdfKeyPlacing({
  marking,
  inHand,
  page,
  pages,
  pickTool,
}: {
  // Whether marks are made now: Reviewing, for a session that reviews.
  marking: boolean;
  inHand: PdfPageTool;
  // The page in view, by its index.
  page: number;
  // The pages' scroller: Enter is heard only with the keys on it.
  pages: HTMLElement | null;
  pickTool: (tool: PdfPageTool) => void;
}) {
  const [placers] = useState(() => new Map<number, PdfPagePlacer>());
  const [focusing, setFocusing] = useState<PdfKeyPlaced | null>(null);

  const register = useCallback(
    (index: number, placer: PdfPagePlacer | null) => {
      if (placer) placers.set(index, placer);
      else placers.delete(index);
    },
    [placers],
  );
  const placed = useCallback(
    (index: number, id: string) => {
      pickTool('select');
      setFocusing({ page: index, id });
    },
    [pickTool],
  );
  const focused = useCallback(() => setFocusing(null), []);

  /** Enter on the pages: the tool in hand's mark placed on the page in view; true where Enter was taken. */
  const onKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey)
      return false;
    if (!marking || event.target !== pages || !placesByKey(inHand)) return false;
    event.preventDefault();
    const answer = placers.get(page)?.() ?? null;
    if (!answer) {
      debugLog(`[pdf] placed-by-key-refused reason=not_drawn page=${page + 1}`);
      return true;
    }
    debugLog(`[pdf] placed-by-key tool=${inHand} page=${page + 1}`);
    void answer.then((id) => {
      if (id) placed(page, id);
    });
    return true;
  };

  const keys = useMemo<PdfPageKeyPlacing>(
    () => ({ register, placed, focusing, focused }),
    [register, placed, focusing, focused],
  );
  return { keys, onKey };
}
