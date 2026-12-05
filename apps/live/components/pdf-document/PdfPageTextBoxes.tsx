'use client';

// A page's text boxes in Editing (docs/specs/035-pdf-documents/editing-text.md "Text boxes"): each box outlined
// faintly, a hairline in the page's own text-box colour clear of its text, the one under the pointer at 3:1, at the
// box's own angle. Text that can't be edited as text says so under the pointer. The outlines take no press of their own: a
// press reaches the page beneath. Nothing of the file is drawn as markup: geometry and LiveDoc's own words.
import {
  PageView,
  PDF_TEXT_BOX_GAP_PT,
  TextBoxes,
  type PageMatrix,
  type TextBox,
} from '@livedoc/pdf-documents';

export const PDF_TEXT_BOX_UNREADABLE = "This text can't be edited as text.";

export function PdfPageTextBoxes({
  matrix,
  width,
  height,
  boxes,
}: {
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points.
  width: number;
  height: number;
  boxes: readonly TextBox[];
}) {
  return (
    <svg
      aria-hidden="true"
      data-pdf-text-boxes={boxes.length}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {boxes.map((box) => (
        <polygon
          key={box.fragments[0]}
          data-pdf-text-box={box.fragments[0]}
          data-pdf-text-box-readable={box.readable ? 'true' : 'false'}
          points={TextBoxes.outline(box, PDF_TEXT_BOX_GAP_PT)
            .map((corner) => PageView.toView(matrix, corner))
            .map(({ x, y }) => `${x},${y}`)
            .join(' ')}
          vectorEffect="non-scaling-stroke"
          strokeWidth={1}
          className="pointer-events-auto fill-transparent stroke-(--pdf-text-box) hover:stroke-(--pdf-text-box-hover)"
        >
          {box.readable ? null : <title>{PDF_TEXT_BOX_UNREADABLE}</title>}
        </polygon>
      ))}
    </svg>
  );
}
