'use client';

// The handles of the text box holding the caret (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects"): a
// small square on its left and right sides, dragged to move that side, and a round rotate handle a gap above its top,
// joined to it by a line, dragged to turn the box, as a mark's (marks.md "Keyboard and accessibility": 24 px targets,
// 44 on touch). Each press keeps the caret's field focused. Hidden from assistive technology: ⌥← ⌥→ and Format >
// Rotate are their keyboard equals.
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { PageMatrix, TextBox } from '@livedoc/pdf-documents';
import { handlePlacesOf, type TextBoxGesture } from '@/lib/pdf-document/pdf-text-box-gesture';

export function PdfTextBoxHandles({
  corners,
  matrix,
  width,
  height,
  gap,
  onStart,
}: {
  // The box's corners as it shows, in page space.
  corners: TextBox['corners'];
  // Page space to view space, as the page is drawn.
  matrix: PageMatrix;
  // The page as it shows, in points: the view space's size.
  width: number;
  height: number;
  // PDF_ROTATE_HANDLE_GAP_PX in view units at the page's scale.
  gap: number;
  onStart: (gesture: TextBoxGesture, event: ReactPointerEvent<HTMLElement>) => void;
}) {
  const { left, right, top, up } = handlePlacesOf(corners, matrix);
  const knob = { x: top.x + up.x * gap, y: top.y + up.y * gap };
  const at = ({ x, y }: { x: number; y: number }) => ({
    left: `${(x / width) * 100}%`,
    top: `${(y / height) * 100}%`,
  });
  const side = (gesture: 'left' | 'right', place: { x: number; y: number }) => (
    <span
      aria-hidden="true"
      data-pdf-text-box-handle={gesture}
      className="pointer-events-auto absolute flex size-chip -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center pointer-coarse:size-11"
      style={at(place)}
      onPointerDown={(event) => onStart(gesture, event)}
    >
      <span className="size-2 rounded-control bg-(--office-focus) outline outline-1 outline-(--office-ground)" />
    </span>
  );
  return (
    <>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full stroke-(--office-focus)"
      >
        <line
          data-pdf-text-box-rotate-line=""
          x1={top.x}
          y1={top.y}
          x2={knob.x}
          y2={knob.y}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {side('left', left)}
      {side('right', right)}
      <span
        aria-hidden="true"
        data-pdf-text-box-handle="rotate"
        className="pointer-events-auto absolute flex size-chip -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center pointer-coarse:size-11"
        style={at(knob)}
        onPointerDown={(event) => onStart('rotate', event)}
      >
        <span className="size-icon-chevron rounded-full bg-(--office-focus) outline outline-1 outline-(--office-ground)" />
      </span>
    </>
  );
}
