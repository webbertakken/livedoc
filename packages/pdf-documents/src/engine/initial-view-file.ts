// A PDF's initial view in the file (docs/specs/035-pdf-documents/document-tools.md "Initial view"): read from the
// catalogue's open action (a destination, a GoTo, or a named destination), `PageLayout` and `PageMode`; and the parts
// the live changes set written back into them, as an addition.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNull,
  PdfNumber,
  PdfRef,
  PdfString,
  type PDF,
  type PDFPage,
  type PdfObject,
} from '@libpdf/core';
import { InitialView, type InitialViewSet, type InitialZoom } from '../initial-view';
import { PageName } from '../page-name';
import { filePlaces } from './write-places';

/** The initial view as the file holds it, with its page's place. */
export type InitialViewRead = InitialView & {
  /** The page by its place in the file, from 0; null where the action names none of its pages. */
  readonly pageIndex: number | null;
};

/** What writing the initial view did to each of the catalogue's three entries. */
export type InitialViewWritten = {
  readonly open: 'set' | 'removed' | 'kept';
  readonly layout: 'set' | 'removed' | 'kept';
  readonly mode: 'set' | 'kept';
};

const direct = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

const nameOf = (value: PdfObject | undefined): string | null =>
  value instanceof PdfName ? value.value : null;

const numberOf = (value: PdfObject | undefined): number | null =>
  value instanceof PdfNumber ? value.value : null;

/** The destination array the open action leads to: itself, a GoTo's `D`, or a named destination's. */
function destinationOf(pdf: PDF, open: PdfObject | undefined): PdfArray | null {
  let destination = direct(pdf, open);
  if (destination instanceof PdfDict) {
    if (nameOf(direct(pdf, destination.get('S'))) !== 'GoTo') return null;
    destination = direct(pdf, destination.get('D'));
  }
  if (destination instanceof PdfString || destination instanceof PdfName) {
    const key = destination instanceof PdfString ? destination.asString() : destination.value;
    destination = direct(pdf, filePlaces(pdf).get(key)?.value);
    if (destination instanceof PdfDict) destination = direct(pdf, destination.get('D'));
  }
  return destination instanceof PdfArray ? destination : null;
}

/** A destination's zoom: `XYZ`'s scale above 0 (kept within the limits), the fits as LiveDoc's, else Default. */
function zoomOf(pdf: PDF, destination: PdfArray): InitialZoom {
  switch (nameOf(direct(pdf, destination.at(1)))) {
    case 'XYZ': {
      const scale = numberOf(direct(pdf, destination.at(4)));
      return scale !== null && scale > 0 ? InitialView.clampScale(scale) : 'default';
    }
    case 'FitH':
    case 'FitBH':
      return 'fit-width';
    case 'Fit':
    case 'FitB':
    case 'FitV':
    case 'FitBV':
    case 'FitR':
      return 'fit-page';
    default:
      return 'default';
  }
}

/** The file's initial view (document-tools.md "Initial view": Read from the file). */
export function readInitialView(pdf: PDF): InitialViewRead {
  const catalog = pdf.getCatalog();
  const pages = pdf.getPages();
  const destination = destinationOf(pdf, catalog.get('OpenAction'));
  const target = destination?.at(0);
  const pageIndex =
    target instanceof PdfRef
      ? pages.findIndex((page) => page.ref?.objectNumber === target.objectNumber)
      : target instanceof PdfNumber && Number.isInteger(target.value)
        ? target.value
        : -1;
  const page = pageIndex >= 0 && pageIndex < pages.length ? pages[pageIndex]! : null;
  return {
    page: page?.ref ? PageName.ofObject(page.ref.objectNumber) : null,
    pageIndex: page ? pageIndex : null,
    zoom: destination ? zoomOf(pdf, destination) : 'default',
    display: InitialView.displayOfLayout(nameOf(direct(pdf, catalog.get('PageLayout')))),
    panel: nameOf(direct(pdf, catalog.get('PageMode'))) === 'UseOutlines',
  };
}

/** The open action's destination: a page and a zoom as the catalogue writes them. */
function openDestination(page: PDFPage, zoom: InitialZoom): PdfArray {
  const ref = page.ref ?? PdfNull.instance;
  if (zoom === 'fit-page') return PdfArray.of(ref, PdfName.of('Fit'));
  if (zoom === 'fit-width') return PdfArray.of(ref, PdfName.of('FitH'), PdfNull.instance);
  return PdfArray.of(
    ref,
    PdfName.of('XYZ'),
    PdfNull.instance,
    PdfNull.instance,
    PdfNumber.of(zoom === 'default' ? 0 : zoom),
  );
}

/**
 * Writes the parts set into the catalogue (document-tools.md "Initial view": In the file): a page or zoom set writes
 * the open action anew over the file's own page and zoom, page 1 at Default taking it away; a display its
 * `PageLayout`; the panel its `PageMode`. `pages` the written file's pages by name, in their order. Null where none is
 * set.
 */
export function writeInitialView(
  pdf: PDF,
  set: InitialViewSet,
  pages: ReadonlyMap<PageName, PDFPage>,
): InitialViewWritten | null {
  if (InitialView.isNone(set)) return null;
  const catalog = pdf.getCatalog();
  let open: InitialViewWritten['open'] = 'kept';
  if (set.page !== undefined || set.zoom !== undefined) {
    const read = readInitialView(pdf);
    const ordered = [...pages.values()];
    const page =
      (set.page ? pages.get(set.page) : undefined) ??
      (read.pageIndex === null ? undefined : pdf.getPages()[read.pageIndex]) ??
      ordered[0];
    const zoom = set.zoom ?? read.zoom;
    if (!page || (page === ordered[0] && zoom === 'default')) {
      catalog.delete('OpenAction');
      open = 'removed';
    } else {
      catalog.set('OpenAction', openDestination(page, zoom));
      open = 'set';
    }
  }
  let layout: InitialViewWritten['layout'] = 'kept';
  if (set.display !== undefined) {
    const name = InitialView.layoutOf(set.display);
    if (name) catalog.set('PageLayout', PdfName.of(name));
    else catalog.delete('PageLayout');
    layout = name ? 'set' : 'removed';
  }
  let mode: InitialViewWritten['mode'] = 'kept';
  if (set.panel !== undefined) {
    catalog.set('PageMode', PdfName.of(set.panel ? 'UseOutlines' : 'UseNone'));
    mode = 'set';
  }
  catalog.dirty = true;
  return { open, layout, mode };
}
