'use client';

// The Text box tool over a page (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": The Text box tool):
// while it is in hand, a drag on the page shows the new box's width as it goes and adds the box once let go; a press
// that never moves past PDF_DRAG_SLOP_PX adds one of its usual width. Escape puts the tool down.
import { useEffect, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { PDF_DRAG_SLOP_PX, type PagePoint } from '@livedoc/pdf-documents';
import type { PdfTextBoxTool } from '@/lib/pdf-document/pdf-text-box-tool';

/** The drag so far, in view space. */
type Drawing = { readonly from: PagePoint; readonly to: PagePoint; readonly dragged: boolean };

export function PdfTextBoxDraw({
  tool,
  width,
  height,
  viewOf,
  onAdd,
}: {
  tool: PdfTextBoxTool;
  // The page as it shows, in points: the view space's size.
  width: number;
  height: number;
  // A point of the window in view space.
  viewOf: (event: { clientX: number; clientY: number }) => PagePoint;
  // Let go: the drag from its start to its end, and whether it moved past the slop.
  onAdd: (from: PagePoint, to: PagePoint, dragged: boolean) => void;
}) {
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  const [drawing, setDrawing] = useState<{
    start: { x: number; y: number };
    shown: Drawing;
  } | null>(null);

  useEffect(() => {
    if (!inHand) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setDrawing(null);
      tool.set(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inHand, tool]);

  if (!inHand) return null;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const at = viewOf(event);
    setDrawing({
      start: { x: event.clientX, y: event.clientY },
      shown: { from: at, to: at, dragged: false },
    });
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drawing) return;
    const dragged =
      drawing.shown.dragged ||
      Math.hypot(event.clientX - drawing.start.x, event.clientY - drawing.start.y) >=
        PDF_DRAG_SLOP_PX;
    setDrawing({ ...drawing, shown: { ...drawing.shown, to: viewOf(event), dragged } });
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!drawing) return;
    const { from, dragged } = drawing.shown;
    setDrawing(null);
    onAdd(from, dragged ? viewOf(event) : from, dragged);
  };

  const shown = drawing?.shown.dragged ? drawing.shown : null;
  return (
    <div
      data-pdf-text-box-draw=""
      aria-hidden="true"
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
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <line
            data-pdf-text-box-draw-width=""
            x1={shown.from.x}
            y1={shown.from.y}
            x2={shown.to.x}
            y2={shown.from.y}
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
