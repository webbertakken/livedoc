// A text field's limit where the reader cannot see it (docs/specs/035-pdf-documents/fields.md "What a file's fields
// are"): `MaxLen` is inheritable (ISO 32000-2, 12.7.5.3), and a field whose widget is apart from it keeps it on the
// field or a field above; the reader reads a widget's own keys only, so the writer reads these, by full name.
import { PdfDict, type PDF } from '@libpdf/core';
import { PDF_FIELD_VALUE_MAX_CHARS, PDF_MAX_FIELDS, PDF_MAX_TREE_DEPTH } from '../limits';

/** The limit of each text field of the file that has one, by full name; the walk up stops at PDF_MAX_TREE_DEPTH. */
export function textLimitsOf(pdf: PDF | null): ReadonlyMap<string, number> {
  const limits = new Map<string, number>();
  const fields = pdf?.getForm()?.getTextFields() ?? [];
  for (const field of fields.slice(0, PDF_MAX_FIELDS)) {
    let dict: PdfDict | undefined = field.acroField();
    for (let depth = 0; dict && depth < PDF_MAX_TREE_DEPTH; depth += 1) {
      const limit = dict.getNumber('MaxLen')?.value;
      if (limit !== undefined) {
        if (Number.isInteger(limit) && limit > 0)
          limits.set(field.name, Math.min(limit, PDF_FIELD_VALUE_MAX_CHARS));
        break;
      }
      const parent = dict.get('Parent', (ref) => pdf!.getObject(ref));
      dict = parent instanceof PdfDict ? parent : undefined;
    }
  }
  return limits;
}
