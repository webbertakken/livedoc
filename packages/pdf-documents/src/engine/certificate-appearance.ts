// A visible certificate signature's appearance (docs/specs/035-pdf-documents/signing.md "The visible appearance"):
// its lines (the signer's name, the date, the reason and place where given) each a line of its own, left-aligned in a
// thin frame, at the largest size from PDF_CERTIFICATE_TEXT_MAX_PT down to PDF_CERTIFICATE_TEXT_MIN_PT at which they fit
// the box, cut at the box below that; real text, in Helvetica or in the mark faces where Helvetica lacks a character.
// A graphic, where chosen, stands in the box's left part, its shape kept, and the lines take the rest.
import {
  PDF_CERTIFICATE_GRAPHIC_INSET_PT,
  PDF_CERTIFICATE_GRAPHIC_SHARE,
  PDF_CERTIFICATE_TEXT_MAX_PT,
  PDF_CERTIFICATE_TEXT_MIN_PT,
} from '../limits';
import type { Box } from '../mark';
import { MarkFaces, type MarkRun } from '../mark-faces';
import type { MarkWords } from '../mark-words';
import { TypedLayout } from '../typed-layout';
import { appearanceOf, type Appearance, type RunSetter } from './appearance';

/** The frame's line, in points. */
const FRAME_PT = 0.5;
/** How far the sizes tried step down, in points. */
const SIZE_STEP_PT = 0.5;
/** The appearance's ink. */
const INK = '#000000';

/** Where a graphic and the lines stand in a visible signature's box. */
export type CertificateLayout = { readonly graphic: Box | null; readonly text: Box };

/**
 * The box shared between a graphic of `aspect` (its width over its height; null for none) and the lines: the graphic
 * fitted within the left `PDF_CERTIFICATE_GRAPHIC_SHARE` of the width and the whole height, less
 * `PDF_CERTIFICATE_GRAPHIC_INSET_PT` all round, centred in the height; the lines from just past it. A graphic with no
 * room or no shape is left out.
 */
export function certificateLayout(box: Box, aspect: number | null): CertificateLayout {
  const [left, bottom, right, top] = box;
  const inset = PDF_CERTIFICATE_GRAPHIC_INSET_PT;
  const room = (right - left) * PDF_CERTIFICATE_GRAPHIC_SHARE - 2 * inset;
  const tall = top - bottom - 2 * inset;
  if (aspect === null || !(aspect > 0) || room <= 0 || tall <= 0)
    return { graphic: null, text: box };
  const width = Math.min(room, tall * aspect);
  const height = width / aspect;
  const middle = (bottom + top) / 2;
  return {
    graphic: [left + inset, middle - height / 2, left + inset + width, middle + height / 2],
    text: [left + width + 2 * inset, bottom, right, top],
  };
}

/** The size the lines are set at in `box`: the largest that fits them, each on a line of its own. */
export function certificateTextSize(box: Box, lines: readonly string[]): number {
  const [left, bottom, right, top] = box;
  const words = lines.join('\n');
  for (
    let size = PDF_CERTIFICATE_TEXT_MAX_PT;
    size > PDF_CERTIFICATE_TEXT_MIN_PT;
    size -= SIZE_STEP_PT
  ) {
    const laid = TypedLayout.lines(words, size, right - left);
    if (laid.length === lines.length && TypedLayout.height(laid.length, size) <= top - bottom)
      return size;
  }
  return PDF_CERTIFICATE_TEXT_MIN_PT;
}

/** The lines as words placed in `box`. */
export function certificateWords(box: Box, lines: readonly string[]): MarkWords {
  const words = lines.join('\n');
  const size = certificateTextSize(box, lines);
  return {
    lines: TypedLayout.place({ rect: box, words, size }).map((line) => ({
      ...line,
      size,
      bold: false,
    })),
    box,
    faces: TypedLayout.faces(words),
    region: TypedLayout.region(words),
  };
}

/** The runs the lines are set in, in the mark faces: none where Helvetica writes them all. */
export function certificateRuns(words: MarkWords): MarkRun[] {
  if (words.faces !== 'embedded') return [];
  return words.lines.flatMap((line) => MarkFaces.runs({ ...line, region: words.region }));
}

/** The appearance in `box`: its frame and its words, drawn within the box and cut at it. */
export function certificateAppearance(
  box: Box,
  words: MarkWords,
  setter: RunSetter | null,
): Appearance {
  const [left, bottom, right, top] = box;
  const inset = FRAME_PT / 2;
  const frame = [
    { x: left + inset, y: bottom + inset },
    { x: right - inset, y: bottom + inset },
    { x: right - inset, y: top - inset },
    { x: left + inset, y: top - inset },
  ];
  const drawn = appearanceOf(
    { fills: [], strokes: [{ points: frame, width: FRAME_PT, round: false, closed: true }] },
    { colour: INK, opacity: 1 },
    words,
    setter,
  );
  return { ...drawn, box };
}
