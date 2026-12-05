'use client';

// A page's text boxes while Editing (docs/specs/035-pdf-documents/editing-text.md "Text boxes"): read once its
// picture is drawn, again for another drawer (a replaced stored file), only while the person is in Editing; leaving
// it shows the page as written. A read that fails leaves the page without boxes and says so in the log.
import { useEffect, useState } from 'react';
import type { PdfEngine, TextBox } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { PdfPageDrawer } from './pdf-page-drawer';

export function usePdfPageTextBoxes(
  engine: Pick<PdfEngine, 'pageTextBoxes'>,
  index: number,
  // The drawer the page's picture was drawn by; none until it is drawn.
  drawnBy: PdfPageDrawer | null,
  // The person is in Editing.
  editing: boolean,
): readonly TextBox[] | null {
  const [held, setHeld] = useState<{ by: PdfPageDrawer; boxes: readonly TextBox[] } | null>(null);
  useEffect(() => {
    if (!drawnBy || !editing || held?.by === drawnBy) return;
    let gone = false;
    engine
      .pageTextBoxes(index)
      .then((read) => {
        if (!gone) setHeld({ by: drawnBy, boxes: read?.boxes ?? [] });
      })
      .catch((error: unknown) => {
        debugLog(`[pdf] boxes-failed page=${index + 1}`, error);
      });
    return () => {
      gone = true;
    };
  }, [drawnBy, held, editing, engine, index]);
  return editing && held && held.by === drawnBy ? held.boxes : null;
}
