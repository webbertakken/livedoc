'use client';

// A page's text boxes while Editing (docs/specs/035-pdf-documents/editing-text.md "Text boxes"): read once its
// picture is drawn, once a file opened (a replaced stored file opens in another engine), only while the person is in
// Editing; a page drawn again in another look keeps the very boxes, so a caret in one stays. Leaving Editing shows the
// page as written. A read that fails leaves the page without boxes and says so in the log.
import { useEffect, useState } from 'react';
import type { PdfEngine, TextBox } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

type Reader = Pick<PdfEngine, 'pageTextBoxes'>;

export function usePdfPageTextBoxes(
  engine: Reader,
  index: number,
  // The page's picture is drawn: the boxes are read after it, never ahead of it.
  drawn: boolean,
  // The person is in Editing.
  editing: boolean,
): readonly TextBox[] | null {
  const [held, setHeld] = useState<{ from: Reader; boxes: readonly TextBox[] } | null>(null);
  const read = held?.from === engine;
  useEffect(() => {
    if (!drawn || !editing || read) return;
    let gone = false;
    engine
      .pageTextBoxes(index)
      .then((answer) => {
        if (!gone) setHeld({ from: engine, boxes: answer?.boxes ?? [] });
      })
      .catch((error: unknown) => {
        debugLog(`[pdf] boxes-failed page=${index + 1}`, error);
      });
    return () => {
      gone = true;
    };
  }, [drawn, read, editing, engine, index]);
  return editing && read ? held.boxes : null;
}
