// What a page takes from the pages above it where it does not say (ISO 32000-2, 7.7.3.4), read through its `Parent`s.
import { PdfDict, PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH } from '../limits';

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;
  return read instanceof PdfDict ? read : null;
};

/** A property the dictionary or one above it in its tree holds, by `Parent`; undefined where none does. */
export function inherited(pdf: PDF, dict: PdfDict, key: string): PdfObject | undefined {
  let at: PdfDict | null = dict;
  for (let depth = 0; at && depth < PDF_MAX_TREE_DEPTH; depth += 1) {
    const value = at.get(key);
    if (value !== undefined) return value;
    at = dictOf(pdf, at.get('Parent'));
  }
  return undefined;
}
