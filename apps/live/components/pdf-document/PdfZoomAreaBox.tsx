'use client';

// The box the Zoom tool's drag draws (docs/specs/035-pdf-documents/reading-surface.md "The toolbar"): where the view
// will zoom to on release, in the window's own place, over the pages and taking no press.
import type { PdfWindowBox } from '@/lib/pdf-document/usePdfZoomArea';

export function PdfZoomAreaBox({ box }: { box: PdfWindowBox | null }) {
  if (!box) return null;
  return (
    <div
      aria-hidden="true"
      data-pdf-zoom-box=""
      className="pointer-events-none fixed z-10 border-2 border-dashed border-(--office-focus) bg-(--office-focus)/10"
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
    />
  );
}
