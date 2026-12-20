// Smart guides (docs/specs/035-pdf-documents/objects.md "Arranging": Smart guides; building-fields.md "Arranging
// fields": Guides): the box around the pictures and shapes, or the fields built, a drag moves, snapped across and up
// apart to the nearest line of the page's others, of its box and of its margins, and every line it then meets. Pure:
// page space or view space in and out, measured as the canvas measures its own.
import {
  boxAlignmentGuides,
  snapBoxToBoxes,
  type AlignmentGuide,
  type GuideBox,
} from '@livedoc/document';
import {
  ObjectAlign,
  PDF_PICTURE_PAGE_MARGIN_PT,
  type ObjectBounds,
  type PlacedObject,
} from '@livedoc/pdf-documents';

/** How far the moved box is snapped, and the guides it then meets, in page space. */
export type PdfObjectGuides = {
  readonly by: { readonly x: number; readonly y: number };
  readonly guides: readonly AlignmentGuide[];
};

const guideBoxOf = ([left, bottom, right, top]: ObjectBounds): GuideBox => ({
  x: left,
  y: bottom,
  width: right - left,
  height: top - bottom,
});

/** The page's box, and its margins where the page is wide and tall enough to have them; in page or view space. */
export function pageGuideBoxes([left, bottom, right, top]: ObjectBounds): GuideBox[] {
  const margin = PDF_PICTURE_PAGE_MARGIN_PT;
  const inner: ObjectBounds = [left + margin, bottom + margin, right - margin, top - margin];
  const page = guideBoxOf([left, bottom, right, top]);
  return inner[2] > inner[0] && inner[3] > inner[1] ? [page, guideBoxOf(inner)] : [page];
}

/**
 * `moved` snapped as one box to `others` and the page's box and margins, within `threshold` points; the guides are
 * every line the snapped box meets, within a tenth of that.
 */
export function guidedMove(
  moved: readonly PlacedObject[],
  others: readonly PlacedObject[],
  page: ObjectBounds,
  threshold: number,
): PdfObjectGuides {
  const boxes = moved.map(ObjectAlign.box);
  const box = guideBoxOf([
    Math.min(...boxes.map(([left]) => left)),
    Math.min(...boxes.map(([, bottom]) => bottom)),
    Math.max(...boxes.map(([, , right]) => right)),
    Math.max(...boxes.map(([, , , top]) => top)),
  ]);
  const targets = [
    ...others.map((each) => guideBoxOf(ObjectAlign.box(each))),
    ...pageGuideBoxes(page),
  ];
  return guidedBox(box, targets, threshold);
}

/**
 * `box` snapped across and up apart to the nearest line of `targets` within `threshold`; the guides are every line the
 * snapped box meets, within a tenth of that. Page space or view space alike.
 */
export function guidedBox(
  box: GuideBox,
  targets: readonly GuideBox[],
  threshold: number,
): PdfObjectGuides {
  const { dx, dy } = snapBoxToBoxes(box, targets, threshold);
  const snapped = { ...box, x: box.x + dx, y: box.y + dy };
  return { by: { x: dx, y: dy }, guides: boxAlignmentGuides(snapped, targets, threshold / 10) };
}
