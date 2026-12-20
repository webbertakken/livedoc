// A form's calculation order (docs/specs/035-pdf-documents/fields.md "Formats and calculations": the order is the
// file's own): the AcroForm's `CO`, each entry a field named by its full name, read through the writer. Null where
// the file gives none, and the fields' own order stands.
import { PdfArray, PdfDict, PdfRef, PdfString, type PDF } from '@libpdf/core';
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
