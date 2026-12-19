'use client';

// The Crop tool over a page (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing": The
// Crop tool): a drag on the page draws a box, shown as it goes; let go past the drag slop, the box is handed on in page
// space, for Crop pages to open with its margins. A press alone draws nothing.
import { useState, type PointerEvent } from 'react';
import {
  PageView,
  PDF_DRAG_SLOP_PX,
  type Box,
  type PageMatrix,
  type PagePoint,
} from '@livedoc/pdf-documents';

/** The drag so far: where it started on screen, and its corners in view space. */
type Drawing = {
  readonly start: { x: number; y: number };
  readonly from: PagePoint;
  readonly to: PagePoint;
  readonly dragged: boolean;
};

export function PdfPageCropTool({
  matrix,
  width,
  height,
  onDraw,
}: {
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points: the view space's size.
  width: number;
  height: number;
  // A box drawn, in page space: two corners, either way round.
  onDraw: (box: Box) => void;
}) {
  const [drawing, setDrawing] = useState<Drawing | null>(null);

  const viewOf = (element: Element, client: { clientX: number; clientY: number }): PagePoint => {
    const rect = element.getBoundingClientRect();
    return {
      x: ((client.clientX - rect.left) / (rect.width || 1)) * width,
      y: ((client.clientY - rect.top) / (rect.height || 1)) * height,
    };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const at = viewOf(event.currentTarget, event);
    setDrawing({ start: { x: event.clientX, y: event.clientY }, from: at, to: at, dragged: false });
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drawing) return;
    const dragged =
      drawing.dragged ||
      Math.hypot(event.clientX - drawing.start.x, event.clientY - drawing.start.y) >=
        PDF_DRAG_SLOP_PX;
    setDrawing({ ...drawing, to: viewOf(event.currentTarget, event), dragged });
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!drawing) return;
    setDrawing(null);
    if (!drawing.dragged) return;
    const a = PageView.toPage(matrix, drawing.from);
    const b = PageView.toPage(matrix, viewOf(event.currentTarget, event));
    if (a && b) onDraw([a.x, a.y, b.x, b.y]);
  };

  const shown = drawing?.dragged ? drawing : null;
  return (
    <div
      data-pdf-crop-tool=""
      className="pointer-events-auto absolute inset-0 cursor-crosshair touch-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrawing(null)}
    >
      {shown ? (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <rect
            data-pdf-crop-drawing=""
            x={Math.min(shown.from.x, shown.to.x)}
            y={Math.min(shown.from.y, shown.to.y)}
            width={Math.abs(shown.to.x - shown.from.x)}
            height={Math.abs(shown.to.y - shown.from.y)}
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            className="stroke-(--office-focus)"
          />
        </svg>
      ) : null}
    </div>
  );
}
