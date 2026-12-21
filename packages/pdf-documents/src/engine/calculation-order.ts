// A form's calculation order (docs/specs/035-pdf-documents/fields.md "Formats and calculations": the order is the
// file's own): the AcroForm's `CO`, each entry a field named by its full name, read through the writer. Null where
// the file gives none, and the fields' own order stands.
import { PdfArray, PdfDict, PdfRef, PdfString, type PDF } from '@libpdf/core';
import { FieldCalculationOrder } from '../field-calculation-order';
import { PDF_MAX_FIELDS, PDF_MAX_TREE_DEPTH } from '../limits';

/** A field's full name: its own name after each of its parents', read no deeper than a tree may go. */
export function fullNameOf(pdf: PDF, field: PdfDict): string | null {
  const parts: string[] = [];
  let at: PdfDict | null = field;
  for (let depth = 0; at && depth < PDF_MAX_TREE_DEPTH; depth += 1) {
    const name = at.get('T');
    if (name instanceof PdfString) parts.unshift(name.asString());
    const parent: unknown = at.get('Parent');
    const next: unknown = parent instanceof PdfRef ? pdf.getObject(parent) : parent;
    at = next instanceof PdfDict ? next : null;
  }
  return parts.length > 0 ? parts.join('.') : null;
}

export function calculationOrder(pdf: PDF): readonly string[] | null {
  const acroForm = pdf.getCatalog().get('AcroForm');
  const form = acroForm instanceof PdfRef ? pdf.getObject(acroForm) : acroForm;
  const listed = form instanceof PdfDict ? form.get('CO') : undefined;
  const order = listed instanceof PdfRef ? pdf.getObject(listed) : listed;
  if (!(order instanceof PdfArray)) return null;
  const names: string[] = [];
  for (let n = 0; n < Math.min(order.length, PDF_MAX_FIELDS); n += 1) {
    const entry = order.at(n);
    const field = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
    const name = field instanceof PdfDict ? fullNameOf(pdf, field) : null;
    if (name) names.push(name);
  }
  return names;
}

/**
 * The calculation order set written as the form's `CO` (building-fields.md "Tab order and calculation order"): the
 * fields it names first, then the file's own order (`own`, read before any field built was written), then the fields
 * built, then, where the file gave none, every other field calculated in the form's order; a name that is no field
 * calculated passed over. How many fields the order holds; null where the file has no form.
 */
export function writeCalculationOrder(
  pdf: PDF,
  set: readonly string[],
  own: readonly string[] | null,
): number | null {
  const held = pdf.getCatalog().get('AcroForm');
  const form = held instanceof PdfRef ? pdf.getObject(held) : held;
  const fields = pdf.getForm()?.getFields();
  if (!(form instanceof PdfDict) || !fields) return null;
  const calculated = new Map<string, PdfRef>();
  for (const field of fields.slice(0, PDF_MAX_FIELDS)) {
    const actions: unknown = field.acroField().get('AA');
    const resolved = actions instanceof PdfRef ? pdf.getObject(actions) : actions;
    const ref = field.getRef();
    if (ref && resolved instanceof PdfDict && resolved.has('C')) calculated.set(field.name, ref);
  }
  const built = (calculationOrder(pdf) ?? []).filter((name) => !own?.includes(name));
  const asked = FieldCalculationOrder.asked(own, built, set);
  const names = FieldCalculationOrder.resolve(asked, [...calculated.keys()]);
  const refs = [...new Set(names)].flatMap((name) => {
    const ref = calculated.get(name);
    return ref ? [ref] : [];
  });
  form.set('CO', PdfArray.of(...refs));
  return refs.length;
}
