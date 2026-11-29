// A page that zooms with the browser (WCAG 1.4.4): a PDF tab (docs/specs/035-pdf-documents/accessibility.md "Seeing")
// and a text document (034-text-documents/editing-surface.md "Zoom": pinch zoom is the browser's own). The editor's
// route pins the viewport at scale 1 for the canvas (live-app.md "Mobile / responsive"), so while such a surface is
// shown its viewport drops the pin, and the pin comes back as the last of them goes.
import { useEffect } from 'react';
import { debugLog } from '@/lib/debug-log';

/** The viewport a zoomable surface keeps: the device's width at scale 1, zoomable. */
export const ZOOMABLE_VIEWPORT = 'width=device-width, initial-scale=1';

// The surfaces shown that hold the page zoomable, and the viewport the first of them found.
let holders = 0;
let pinned: string | null = null;

/** Holds the page zoomable while the calling surface (`kind`, for the log) is shown. */
export function useZoomablePage(kind: string): void {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return;
    if (holders++ === 0) {
      pinned = meta.content;
      meta.content = ZOOMABLE_VIEWPORT;
    }
    debugLog(`[viewport] zoomable for ${kind}`);
    return () => {
      if (--holders > 0) return;
      meta.content = pinned!;
      pinned = null;
      debugLog(`[viewport] pinned again after ${kind}`);
    };
  }, [kind]);
}
