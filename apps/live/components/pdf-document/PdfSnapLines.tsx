'use client';

// The page's own lines a line or shape is snapped to as it is drawn (docs/specs/035-pdf-documents/marks.md "Making a
// mark": Snapping), each a thin line in the focus colour over the one it is, as smart guides are.
import { PageView, type PageMatrix, type Segment } from '@livedoc/pdf-documents';

export function PdfSnapLines({
  lines,
  matrix,
  width,
  height,
}: {
  lines: readonly Segment[];
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  width: number;
  height: number;
}) {
  if (lines.length === 0) return null;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {lines.map(([x1, y1, x2, y2]) => {
        const from = PageView.toView(matrix, { x: x1, y: y1 });
        const to = PageView.toView(matrix, { x: x2, y: y2 });
        return (
          <line
            key={`${x1} ${y1} ${x2} ${y2}`}
            data-pdf-snap-line=""
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            vectorEffect="non-scaling-stroke"
            strokeWidth={1}
            className="stroke-(--office-focus)"
          />
        );
      })}
    </svg>
  );
}
