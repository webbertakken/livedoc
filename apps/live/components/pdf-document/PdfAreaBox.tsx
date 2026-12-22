'use client';

// The box a dragged area draws (docs/specs/035-pdf-documents/reading-surface.md "The toolbar": the Zoom tool; "Edit":
// Take a snapshot): dashed while dragged, where the tool acts on release; solid once a snapshot is copied, with what
// was done just under it, so what was copied stays in sight. It sits in the window's own place, over the pages, and
// takes no press. What it says is said to a screen reader by the surface's own polite line, so the box is hidden from
// one.
import type { PdfWindowBox } from '@/lib/pdf-document/usePdfAreaDrag';

export function PdfAreaBox({
  box,
  tool,
  done,
}: {
  box: PdfWindowBox | null;
  tool: 'zoom' | 'snapshot';
  // What was done with the box, shown on it; a box being dragged has none.
  done?: string;
}) {
  if (!box) return null;
  return (
    <div
      aria-hidden="true"
      data-pdf-area-box={tool}
      data-pdf-area-done={done ? '' : undefined}
      className={`pointer-events-none fixed z-10 border-2 border-(--office-focus) bg-(--office-focus)/10 ${
        done ? 'border-solid' : 'border-dashed'
      }`}
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
    >
      {done ? (
        <span className="absolute top-full left-0 mt-1 rounded-control bg-(--office-primary) px-2 py-1 text-supporting whitespace-nowrap text-(--office-primary-ink) shadow-sm">
          {done}
        </span>
      ) : null}
    </div>
  );
}
