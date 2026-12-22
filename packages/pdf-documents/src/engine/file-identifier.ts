// A PDF's identifier (docs/specs/035-pdf-documents/saving.md "A bake is deterministic").
import { PdfArray, PdfString, type PDF } from '@libpdf/core';

/** The bytes of a file identifier (ISO 32000-2, 14.4): sixteen. */
const FILE_ID_BYTES = 16;

/**
 * Gives a file with no identifier one (saving.md "A file with no identifier"): the first bytes of the stored file's
 * SHA-256, twice, where the writer would draw random ones and the bake would differ wherever it runs.
 */
export async function identify(pdf: PDF, stored: Uint8Array<ArrayBuffer>): Promise<void> {
  const { trailer } = pdf.context.info;
  const ids = trailer.getArray('ID');
  if (ids && ids.length >= 2 && ids.toArray().every((id) => id instanceof PdfString)) return;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', stored));
  const id = digest.slice(0, FILE_ID_BYTES);
  trailer.set('ID', PdfArray.of(new PdfString(id, 'hex'), new PdfString(id, 'hex')));
}
