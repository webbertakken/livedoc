// A page's fields put in an order by hand (docs/specs/035-pdf-documents/building-fields.md "Tab order and calculation
// order": By hand): the page's widgets rewritten in the order's place keys, each a full name, `#` and its number among
// that name's widgets on the page; a widget the order does not name after those it names, as declared. Every other
// annotation keeps its place in the list. The list is held in the page, as the bake holds it.
import { PdfArray, PdfDict, PdfName, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import { FieldTabOrder } from '../field-tab-order';
import { fullNameOf } from './calculation-order';

/** The page's widgets put in `order`; how many it holds. */
export function widgetsInOrder(pdf: PDF, page: PdfDict, order: readonly string[]): number {
  const named = page.get('Annots');
  const list = named instanceof PdfRef ? pdf.getObject(named) : named;
  if (!(list instanceof PdfArray)) return 0;
  const entries: PdfObject[] = [];
  for (let at = 0; at < list.length; at += 1) {
    const entry = list.at(at);
    if (entry) entries.push(entry);
  }
  const widgets = entries.flatMap((entry, at) => {
    const annotation = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
    if (!(annotation instanceof PdfDict)) return [];
    const subtype = annotation.get('Subtype');
    if (!(subtype instanceof PdfName) || subtype.value !== 'Widget') return [];
    const name = fullNameOf(pdf, annotation);
    return name ? [{ entry, at, name }] : [];
  });
  const ordered = FieldTabOrder.byHand(widgets, order);
  const slots = widgets.map(({ at }) => at);
  const written = [...entries];
  ordered.forEach(({ entry }, n) => {
    written[slots[n]!] = entry;
  });
  page.set('Annots', PdfArray.of(...written));
  return widgets.length;
}
