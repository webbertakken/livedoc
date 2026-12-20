// A redaction mark as it will look applied (docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction
// mark": Hovering): each box it covers filled in its fill, its overlay words set over it as RedactionOverlayLayout
// places them. Drawn over the page as it is, never multiplied into it, so the fill hides what it covers here as
// applying will in the file.
import {
  MarkDrawing,
  PageView,
  RedactionOverlayLayout,
  type Box,
  type PageMatrix,
  type Quad,
  type RedactionMark,
} from '@livedoc/pdf-documents';

/** A quad's upright bounds: the box its overlay words are set in. */
const boundsOf = (quad: Quad): Box => {
  const xs = [quad[0], quad[2], quad[4], quad[6]];
  const ys = [quad[1], quad[3], quad[5], quad[7]];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

export function PdfRedactionApplied({
  matrix,
  width,
  height,
  mark,
}: {
  matrix: PageMatrix;
  width: number;
  height: number;
  mark: RedactionMark;
}) {
  const { fills } = MarkDrawing.applied(mark);
  const { overlay } = mark;
  const [a, b, c, d] = matrix;
  return (
    <svg
      aria-hidden="true"
      data-pdf-redaction-applied={mark.id}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {fills.map((points, at) => (
        <polygon
          key={at}
          fill={mark.fill}
          points={points
            .map((point) => PageView.toView(matrix, point))
            .map(({ x, y }) => `${x},${y}`)
            .join(' ')}
        />
      ))}
      {overlay ? (
        <g
          fill={overlay.colour}
          fontFamily={`${overlay.font ? `"${overlay.font}", ` : ''}Helvetica, Arial, sans-serif`}
          style={{ whiteSpace: 'pre' }}
        >
          {mark.quads.flatMap((quad, n) =>
            RedactionOverlayLayout.place(boundsOf(quad), overlay).map((line, at) => {
              const start = PageView.toView(matrix, { x: line.x, y: line.y });
              return (
                <text
                  key={`${n} ${at}`}
                  transform={`matrix(${a} ${b} ${-c} ${-d} ${start.x} ${start.y})`}
                  fontSize={overlay.size}
                  textLength={line.width}
                  lengthAdjust="spacingAndGlyphs"
                >
                  {line.text}
                </text>
              );
            }),
          )}
        </g>
      ) : null}
    </svg>
  );
}
