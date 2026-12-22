'use client';

// A page's place among the pages (docs/specs/035-pdf-documents/reading-surface.md "The pages"; accessibility.md "The
// accessible tree": pages not near the viewport are a named, empty region): the page itself while it is held near
// view, else its region alone, the size of the page, named for it. A thousand-page file so holds a full page for the
// few around the view, never a thousand (performance.md "Measured again"). As a page leaves, what is waiting to
// draw it is let go.
import { memo, useCallback, useEffect, useRef } from 'react';
import { PdfView } from '@/lib/pdf-document/pdf-view';
import { debugLog } from '@/lib/debug-log';
import { useWithinHas } from '@/lib/pdf-document/useWithin';
import { PdfHeldPage, type PdfPageProps } from './PdfPage';
import { pageRegionName } from './PdfPageReading';

export const PdfPageSlot = memo(function PdfPageSlot(props: PdfPageProps) {
  const { index, count, page, cssPerPoint, left, top, turns, register, holding, drawer } = props;
  const held = useWithinHas(holding, index);
  const wasHeld = useRef(false);
  // One function, so the watch is handed the region once, not on every render.
  const attach = useCallback(
    (element: HTMLElement | null) => register(index, element),
    [register, index],
  );
  useEffect(() => {
    if (held) {
      wasHeld.current = true;
      return;
    }
    if (!wasHeld.current) return;
    wasHeld.current = false;
    debugLog(`[pdf] page-let-go page=${index + 1}`);
    drawer.forget(index);
  }, [held, index, drawer]);
  if (held) return <PdfHeldPage {...props} />;
  const shown = PdfView.sizeTurned(page, turns);
  return (
    <div
      ref={attach}
      role="region"
      aria-label={pageRegionName(index, count, page.label)}
      data-pdf-page={index + 1}
      data-pdf-page-name={page.name}
      data-pdf-page-drawn="false"
      className="absolute bg-(--pdf-paper) shadow-sm outline outline-1 outline-(--office-line)"
      style={{ left, top, width: shown.width * cssPerPoint, height: shown.height * cssPerPoint }}
    />
  );
});
