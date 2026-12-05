// Choosing a visible certificate signature's place (docs/specs/035-pdf-documents/signing.md "Choosing the place"): a
// drag draws the box; a press, or a drag narrower or lower than PDF_CERTIFICATE_BOX_MIN_PT, places a box of
// PDF_CERTIFICATE_BOX_WIDTH_PT by PDF_CERTIFICATE_BOX_HEIGHT_PT centred on it, held to the page; a press inside an empty
// signature field the file shows takes that field. A box is chosen on the page as it reads (signing.md "The visible
// appearance": On a page the file turns).
import {
  PDF_CERTIFICATE_BOX_HEIGHT_PT,
  PDF_CERTIFICATE_BOX_MIN_PT,
  PDF_CERTIFICATE_BOX_WIDTH_PT,
  PageReading,
  type Box,
  type PageField,
  type PagePoint,
} from '@livedoc/pdf-documents';
import type { SignaturePlace } from '@livedoc/pdf-documents/signing';
import { signatureFieldAt } from './pdf-signature-field';

/** One side of the box held to the page's: the box moved inside it, or the page's own where it is wider. */
const held = (low: number, size: number, from: number, to: number): [number, number] => {
  if (size >= to - from) return [from, to];
  const start = Math.min(Math.max(low, from), to - size);
  return [start, start + size];
};

/** The box a press places: its natural size, centred on the press, held to the page. */
export function pressedBox(at: PagePoint, page: Box): Box {
  const [left, right] = held(
    at.x - PDF_CERTIFICATE_BOX_WIDTH_PT / 2,
    PDF_CERTIFICATE_BOX_WIDTH_PT,
    page[0],
    page[2],
  );
  const [bottom, top] = held(
    at.y - PDF_CERTIFICATE_BOX_HEIGHT_PT / 2,
    PDF_CERTIFICATE_BOX_HEIGHT_PT,
    page[1],
    page[3],
  );
  return [left, bottom, right, top];
}

/**
 * The place a press chooses: the empty signature field it lands in, else a box centred on it, its natural size as the
 * page reads, held to the page.
 */
export function pressedPlace(
  index: number,
  at: PagePoint,
  reading: PageReading,
  fields: readonly PageField[],
): SignaturePlace {
  const field = signatureFieldAt(
    fields.filter((each) => !each.signed),
    at,
  );
  return field
    ? { kind: 'field', name: field.name }
    : {
        kind: 'box',
        page: index,
        rect: PageReading.boxOnPage(
          reading,
          pressedBox(PageReading.fromPage(reading, at), PageReading.box(reading)),
        ),
      };
}

/** The place a drag chooses: the box drawn, or, too small, a press where it began. */
export function draggedPlace(
  index: number,
  rect: Box,
  from: PagePoint,
  reading: PageReading,
  fields: readonly PageField[],
): SignaturePlace {
  const [left, bottom, right, top] = rect;
  if (right - left < PDF_CERTIFICATE_BOX_MIN_PT || top - bottom < PDF_CERTIFICATE_BOX_MIN_PT)
    return pressedPlace(index, from, reading, fields);
  return { kind: 'box', page: index, rect };
}
