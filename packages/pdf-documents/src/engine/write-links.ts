// The links added in Editing, written into the file (docs/specs/035-pdf-documents/objects.md "In the file"): each on
// its page as a `Link` annotation named by its own name; invisible, with no border; visible, its border and colour as
// Acrobat writes a link's, and no appearance; locked, its Locked flag; a page as a destination at its crop box's
// top left corner, the reader's zoom kept; a named place by its name; an address as a `URI` action. An addition: no page content changes.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfString,
  type PDF,
  type PDFPage,
} from '@libpdf/core';
import { PDF_LINK_DASH_PT } from '../limits';
import { LinkLook } from '../link-look';
import { LOCKED } from './annotation-entries';
import { channelOf } from './appearance';
import type { AddedLinkEdited } from '../live-changes';
import type { PageName } from '../page-name';
import { holdList } from './page-annotations';
import { shownBoxOf } from './page-box-file';
import type { PlaceNameOf } from './write-places';

/** The links written into the file, and those whose page, page to go to or place to go to the file does not hold. */
export type LinksWritten = { readonly count: number; readonly lost: number };

const STYLE_NAMES = { solid: 'S', dashed: 'D', underline: 'U' } as const;

/** A link's border, `Border` and `BS`, and its colour `C`; invisible, a border of no width alone. */
function writeLook(annotation: PdfDict, look: LinkLook | null): void {
  const zero = PdfNumber.of(0);
  if (!look) {
    annotation.set('Border', PdfArray.of(zero, zero, zero));
    annotation.delete('BS');
    annotation.delete('C');
    return;
  }
  const width = PdfNumber.of(LinkLook.widthPt(look.lineWidth));
  const dashed = look.lineStyle === 'dashed';
  const dash = () => PdfArray.of(PdfNumber.of(PDF_LINK_DASH_PT), PdfNumber.of(PDF_LINK_DASH_PT));
  annotation.set(
    'Border',
    dashed ? PdfArray.of(zero, zero, width, dash()) : PdfArray.of(zero, zero, width),
  );
  const style = PdfDict.of({ W: width, S: PdfName.of(STYLE_NAMES[look.lineStyle]) });
  if (dashed) style.set('D', dash());
  annotation.set('BS', style);
  const channel = (at: number) => PdfNumber.of(channelOf(look.line, at));
  annotation.set('C', PdfArray.of(channel(1), channel(3), channel(5)));
}

export function writeLinks(
  pdf: PDF,
  pages: ReadonlyMap<PageName, PDFPage>,
  links: readonly AddedLinkEdited[],
  nameOf: PlaceNameOf,
): LinksWritten {
  let count = 0;
  let lost = 0;
  for (const link of links) {
    const page = pages.get(link.page);
    const goesTo = 'page' in link.to ? pages.get(link.to.page) : null;
    const place = 'place' in link.to ? nameOf(link.to.place) : undefined;
    if (!page || goesTo === undefined || place === null) {
      lost += 1;
      continue;
    }
    holdList(pdf, page);
    const [left, bottom, right, top] = link.rect;
    const rect = { x: left, y: bottom, width: right - left, height: top - bottom };
    const shown = goesTo ? shownBoxOf(pdf, goesTo.dict) : null;
    const annotation = page.addLinkAnnotation(
      goesTo && shown
        ? {
            rect,
            borderWidth: 0,
            destination: { page: goesTo, type: 'XYZ', left: shown[0], top: shown[3] },
          }
        : { rect, borderWidth: 0, uri: 'address' in link.to ? link.to.address : '' },
    ).dict;
    if (place !== undefined) {
      annotation.delete('A');
      annotation.set('Dest', PdfString.fromString(place));
    }
    annotation.set('NM', PdfString.fromString(link.name));
    writeLook(annotation, link.look ?? null);
    if (link.locked)
      annotation.set('F', PdfNumber.of((annotation.getNumber('F')?.value ?? 0) | LOCKED));
    count += 1;
  }
  return { count, lost };
}
