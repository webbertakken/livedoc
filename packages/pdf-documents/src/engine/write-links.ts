// The links added in Editing, written into the file (docs/specs/035-pdf-documents/objects.md "In the file"): each on
// its page as a `Link` annotation named by its own name, with no border; a page as a destination at its crop box's
// top left corner, the reader's zoom kept; an address as a `URI` action. An addition: no page content changes.
import { PdfArray, PdfNumber, PdfString, type PDF, type PDFPage } from '@libpdf/core';
import type { AddedLinkEdited } from '../live-changes';
import type { PageName } from '../page-name';
import { holdList } from './page-annotations';

/** The links written into the file, and those whose page, or whose page to go to, the file does not hold. */
export type LinksWritten = { readonly count: number; readonly lost: number };

export function writeLinks(
  pdf: PDF,
  pages: ReadonlyMap<PageName, PDFPage>,
  links: readonly AddedLinkEdited[],
): LinksWritten {
  let count = 0;
  let lost = 0;
  for (const link of links) {
    const page = pages.get(link.page);
    const goesTo = 'page' in link.to ? pages.get(link.to.page) : null;
    if (!page || goesTo === undefined) {
      lost += 1;
      continue;
    }
    holdList(pdf, page);
    const [left, bottom, right, top] = link.rect;
    const rect = { x: left, y: bottom, width: right - left, height: top - bottom };
    const crop = goesTo?.getCropBox();
    const annotation = page.addLinkAnnotation(
      goesTo && crop
        ? {
            rect,
            borderWidth: 0,
            destination: { page: goesTo, type: 'XYZ', left: crop.x, top: crop.y + crop.height },
          }
        : { rect, borderWidth: 0, uri: 'address' in link.to ? link.to.address : '' },
    ).dict;
    annotation.set('NM', PdfString.fromString(link.name));
    annotation.set('Border', PdfArray.of(PdfNumber.of(0), PdfNumber.of(0), PdfNumber.of(0)));
    count += 1;
  }
  return { count, lost };
}
