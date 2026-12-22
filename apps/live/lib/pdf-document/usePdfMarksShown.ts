'use client';

// View > Marks (docs/specs/035-pdf-documents/reading-surface.md "View"; keyboard-shortcuts.md "Reading": ⌘⇧8): every
// mark shown or hidden, for this person alone, while the PDF is open. Hidden, the pages are drawn without the file's
// marks and LiveDoc's, and the margin's cards go with them; the comments panel still lists every thread. Taking a mark
// tool, or choosing a thread, shows them again, so nothing is made or read unseen.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { SHOW_MARKS } from './pdf-menus';

export type PdfMarksShown = {
  shown: boolean;
  actions: OfficeActions;
  // Shows them again, where they were hidden.
  show: () => void;
};

/** Whether the marks are shown, and View > Marks; `offered` once the PDF is open. */
export function usePdfMarksShown(offered: boolean): PdfMarksShown {
  const [hidden, setHidden] = useState(false);
  const show = useCallback(() => {
    setHidden((was) => {
      if (was) debugLog('[pdf] marks-shown on=yes by=wake');
      return false;
    });
  }, []);
  const actions = useMemo(
    (): OfficeActions =>
      offered
        ? {
            [SHOW_MARKS]: {
              run: () => {
                track('Pdf', 'Toggled', hidden ? 'MarksShown' : 'MarksHidden');
                debugLog(`[pdf] marks-shown on=${hidden ? 'yes' : 'no'} by=choice`);
                setHidden(!hidden);
              },
              checked: !hidden,
            },
          }
        : {},
    [offered, hidden],
  );
  return { shown: !hidden, actions, show };
}

/** Shows the marks again each time `wake` becomes something new: the mark tool taken, or the thread chosen. */
export function usePdfMarksWake(wake: string | null, show: () => void): void {
  const last = useRef(wake);
  useEffect(() => {
    if (wake === last.current) return;
    last.current = wake;
    if (wake !== null) show();
  }, [wake, show]);
}
