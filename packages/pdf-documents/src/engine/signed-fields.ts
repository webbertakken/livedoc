// The signature fields a file has signed, by the byte range each one's signature names (docs/specs/035-pdf-documents/
// signing.md "Which signature, and whether a DSS names it"; "Keyboard and accessibility": a field is its signature's
// where the field's signature names the same byte range). Read through the writer.
import { PdfArray, type PDF } from '@libpdf/core';

type SignatureField = ReturnType<
  NonNullable<ReturnType<PDF['getForm']>>['getSignatureFields']
>[number];
import { signatureCoverage } from './signature-coverage';

/** A signed field: its full name, and its signature's byte range of four numbers. */
export type SignedField = {
  readonly name: string;
  readonly range: readonly number[];
  /** How many bytes the file had when it was signed; null where the signature covers more or less than it may. */
  readonly signedBytes: number | null;
};

/** A field's signature; null where it has none, or it lies behind a protection the writer can't undo. */
function signatureOf(field: SignatureField) {
  try {
    return field.getSignatureDict();
  } catch {
    return null;
  }
}

/** Each signature field of `file` whose signature names a byte range of four numbers, in the form's order. */
export function signedFields(pdf: PDF | null, file: Uint8Array): SignedField[] {
  const out: SignedField[] = [];
  for (const field of pdf?.getForm()?.getSignatureFields() ?? []) {
    const range = signatureOf(field)?.get('ByteRange');
    if (!(range instanceof PdfArray) || range.length !== 4) continue;
    const numbers = range.toArray().map((item) => (item.type === 'number' ? item.value : NaN));
    out.push({
      name: field.name,
      range: numbers,
      signedBytes: signatureCoverage(numbers, file)?.signedBytes ?? null,
    });
  }
  return out;
}

/** The signed field whose signature names `range`; null where none does. */
export const fieldOfRange = (
  fields: readonly SignedField[],
  range: readonly number[],
): string | null =>
  fields.find(
    (field) => field.range.length === range.length && field.range.every((n, at) => n === range[at]),
  )?.name ?? null;
