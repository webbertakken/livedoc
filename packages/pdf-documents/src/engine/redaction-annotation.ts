// A redaction mark as the standard's `Redact` (docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction
// mark": In the file), not yet applied, so another reader can apply it too: `QuadPoints` its quadrilaterals, `Rect`
// their bounds, `C` its outline, `IC` its fill, `OverlayText`, `Repeat`, `DA` and `Q` its overlay. Its appearance, its
// outline as drawn here, and its `RO`, its look when applied (redaction-applied.ts), are the bake's to add.
import { PdfArray, PdfBool, PdfDict, PdfName, PdfNumber, PdfString } from '@libpdf/core';
import { Mark, type RedactionMark } from '../mark';
import type { OverlayAlign } from '../redaction-look';
import { channelOf, defaultAppearanceOf } from './appearance';

/** LiveDoc's own entry on a `Redact`: its overlay's family where it is not Helvetica, which `DA` cannot name. */
export const OVERLAY_FONT_KEY = 'LDo';

/** Each alignment as `Q` numbers it. */
export const OVERLAY_FILE_ALIGNS = { left: 0, centre: 1, right: 2 } as const satisfies Record<
  OverlayAlign,
  number
>;

/** The annotation flag that prints it (marks.md "In the file"). */
const PRINT = 4;

const colourArray = (colour: string): PdfArray =>
  new PdfArray([1, 3, 5].map((at) => PdfNumber.of(channelOf(colour, at))));

/** The `Redact` dictionary of `mark`, its appearance not yet added. */
export function redactionDict(mark: RedactionMark): PdfDict {
  const [left, bottom, right, top] = Mark.bounds(mark);
  const dict = PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of('Redact'),
    Rect: new PdfArray([left, bottom, right, top].map((n) => PdfNumber.of(n))),
    QuadPoints: new PdfArray(mark.quads.flat().map((n) => PdfNumber.of(n))),
    C: colourArray(mark.colour),
    F: PdfNumber.of(PRINT),
  });
  if (mark.fill) dict.set('IC', colourArray(mark.fill));
  const { overlay } = mark;
  if (overlay) {
    dict.set('OverlayText', PdfString.fromString(overlay.words));
    dict.set('DA', PdfString.fromString(defaultAppearanceOf(overlay.size, overlay.colour)));
    dict.set('Q', PdfNumber.of(OVERLAY_FILE_ALIGNS[overlay.align ?? 'centre']));
    if (overlay.repeat) dict.set('Repeat', PdfBool.of(true));
    if (overlay.font) dict.set(OVERLAY_FONT_KEY, PdfString.fromString(overlay.font));
  }
  return dict;
}
