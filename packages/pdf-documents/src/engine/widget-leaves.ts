// A widget leaving its form (ISO 32000-2, 12.7.4): its field keeps its other widgets, and a field left with no widget
// leaves its parent's `Kids` or the form's `Fields`. Redaction clears the value with it (redaction-and-protection.md
// "What applying does to the content"); a field of the file deleted keeps it for its other places
// (building-fields.md "A field of the file"). Read and written with the writer.
import { PdfArray, PdfDict, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH } from '../limits';

const dictOf = (pdf: PDF, entry: PdfObject | undefined): PdfDict | null => {
  const dict = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
  return dict instanceof PdfDict ? dict : null;
};

const objectOf = (entry: PdfObject | undefined): number | null =>
  entry instanceof PdfRef ? entry.objectNumber : null;

/** `list` without `entry`. */
export function without(list: PdfArray, entry: PdfObject): PdfObject[] {
  const own = objectOf(entry);
  return list
    .toArray()
    .filter((each) => each !== entry && (own === null || objectOf(each) !== own));
}

/**
 * A widget leaving its field: with `clearValue`, its field and every field above it lose `V` and its fellow widgets
 * their appearance, which still shows the value. A widget that is its own field leaves the form, and a field left with
 * no widget leaves its parent's `Kids` or the form's `Fields`. The widget's page is not touched. Answers whether its
 * field left the form, no widget of it left.
 */
export function widgetLeaves(
  pdf: PDF,
  entry: PdfObject,
  widget: PdfDict,
  { clearValue }: { readonly clearValue: boolean },
): boolean {
  const acroForm = pdf.getCatalog().getDict('AcroForm', (ref) => pdf.getObject(ref));
  const parentEntry = widget.get('Parent');
  const parent = dictOf(pdf, parentEntry);
  const merged = !parent || widget.has('T');
  const field = merged ? widget : parent;
  if (clearValue)
    for (let at: PdfDict | null = field, depth = 0; at && depth <= PDF_MAX_TREE_DEPTH; depth += 1) {
      at.delete('V');
      at = dictOf(pdf, at.get('Parent'));
    }
  let leavingEntry: PdfObject | undefined = entry;
  let leavingFrom: PdfDict | null = merged ? parent : field;
  if (!merged && field) {
    const kids = field.getArray('Kids', (ref) => pdf.getObject(ref));
    const left = kids ? without(kids, entry) : [];
    field.set('Kids', new PdfArray(left));
    if (clearValue) for (const kid of left) dictOf(pdf, kid)?.delete('AP');
    if (left.length > 0) return false;
    leavingEntry = parentEntry;
    leavingFrom = dictOf(pdf, field.get('Parent'));
  }
  if (!leavingEntry) return true;
  if (leavingFrom) {
    const kids = leavingFrom.getArray('Kids', (ref) => pdf.getObject(ref));
    if (kids) leavingFrom.set('Kids', new PdfArray(without(kids, leavingEntry)));
    return true;
  }
  const fields = acroForm?.getArray('Fields', (ref) => pdf.getObject(ref));
  if (acroForm && fields) acroForm.set('Fields', new PdfArray(without(fields, leavingEntry)));
  return true;
}
