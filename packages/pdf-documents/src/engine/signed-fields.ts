// The signature fields a file has signed, by the byte range each one's signature names (docs/specs/035-pdf-documents/
// signing.md "Which signature, and whether a DSS names it"; "Keyboard and accessibility": a field is its signature's
// where the field's signature names the same byte range). Read through the writer.
import { PdfArray, type PDF } from '@libpdf/core';

/** A signed field: its full name, and its signature's byte range of four numbers. */
export type SignedField = { readonly name: string; readonly range: readonly number[] };

/** Each signature field whose signature names a byte range of four numbers, in the form's order. */
export function signedFields(pdf: PDF | null): SignedField[] {
  const out: SignedField[] = [];
  for (const field of pdf?.getForm()?.getSignatureFields() ?? []) {
    const range = field.getSignatureDict()?.get('ByteRange');
    if (!(range instanceof PdfArray) || range.length !== 4) continue;
    out.push({
      name: field.name,
      range: range.toArray().map((item) => (item.type === 'number' ? item.value : NaN)),
    });
  }
  return out;
}

/** Where a signed field's signature ends: its byte range's second run's end; NaN where it does not say. */
export const signedEnd = ({ range }: SignedField): number => (range[2] ?? NaN) + (range[3] ?? NaN);

/** The signed field whose signature names `range`; null where none does. */
export const fieldOfRange = (
  fields: readonly SignedField[],
  range: readonly number[],
): string | null =>
  fields.find(
    (field) => field.range.length === range.length && field.range.every((n, at) => n === range[at]),
  )?.name ?? null;
