// Entries of LiveDoc's own in a PDF's document information (docs/specs/020-import-export/remarkable-import.md "Notes
// on a board"): a sent board names the board it came from under `LiveDocBoard`, which the tablet keeps with the PDF and
// a notebook import reads back. The writer checks a name and value here; the reader finds one by name in any PDF.
import { PDF, PdfDict, PdfString } from '@libpdf/core';
import { PDF_PROPERTY_MAX_CHARS } from '../limits';

/** A name of LiveDoc's own: a letter, then letters or digits, at most 64 in all (a plain PDF name, nothing to escape). */
const ENTRY_NAME = /^[A-Za-z][A-Za-z0-9]{0,63}$/;

/** The entries the PDF standard names, which the writer sets itself. */
const STANDARD_NAMES: ReadonlySet<string> = new Set([
  'Title',
  'Author',
  'Subject',
  'Keywords',
  'Creator',
  'Producer',
  'CreationDate',
  'ModDate',
  'Trapped',
]);

/** Whether entries may be written: plain names the standard does not own, values within the property cap. */
export function infoEntriesWritable(info: Readonly<Record<string, string>>): boolean {
  return Object.entries(info).every(
    ([name, value]) =>
      ENTRY_NAME.test(name) && !STANDARD_NAMES.has(name) && value.length <= PDF_PROPERTY_MAX_CHARS,
  );
}

/** A PDF's document information; null when it has none. */
export function infoDictOf(pdf: PDF): PdfDict | null {
  const ref = pdf.context.info.trailer.getRef('Info');
  const info = ref ? pdf.getObject(ref) : null;
  return info instanceof PdfDict ? info : null;
}

/**
 * One entry of a PDF's document information, as text; null when the file is no PDF, has no document information,
 * or the entry is missing or not text.
 */
export async function readInfoEntry(bytes: Uint8Array, name: string): Promise<string | null> {
  let pdf: PDF;
  try {
    pdf = await PDF.load(bytes);
  } catch {
    return null;
  }
  const entry = infoDictOf(pdf)?.get(name);
  return entry instanceof PdfString ? entry.asString() : null;
}
