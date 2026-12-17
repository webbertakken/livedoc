'use client';

// The caret and the selection in the open text box (docs/specs/035-pdf-documents/editing-text.md "Typing": the caret
// and the selection, LiveDoc's own, drawn where the laid-out characters lie, at the box's angle, in the page's own
// colours): the caret a line the height of its line's size, the selection a tint a line. Hidden from assistive
// technology: the caret's field holds the box's words.
import type { PagePoint } from '@livedoc/pdf-documents';

export function PdfTextCaretMarks({
  caret,
  at,
  tints,
  width,
  height,
}: {
  // The caret as a line from its foot to its head in view space, or null while text is selected.
  caret: readonly [PagePoint, PagePoint] | null;
  // The caret's place among the box's characters.
  at: number;
  // The selection, a polygon a line, in view space.
  tints: readonly (readonly PagePoint[])[];
  // The page as it shows, in points.
  width: number;
  height: number;
}) {
  return (
    <svg
      aria-hidden="true"
      data-pdf-text-caret={caret ? at : undefined}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full"
    >
      {tints.map((points, index) => (
        <polygon
          key={index}
          data-pdf-text-selection=""
          points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
          className="fill-(--pdf-text-selection) mix-blend-multiply"
        />
      ))}
      {caret ? (
        <line
          x1={caret[0].x}
          y1={caret[0].y}
          x2={caret[1].x}
          y2={caret[1].y}
          vectorEffect="non-scaling-stroke"
          strokeWidth={1.5}
          className="stroke-(--pdf-text-caret)"
        />
      ) : null}
    </svg>
  );
}
