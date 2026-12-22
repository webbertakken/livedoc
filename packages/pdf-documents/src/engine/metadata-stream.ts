// A PDF's XMP metadata as the file holds it (docs/specs/035-pdf-documents/document-tools.md "Description"): the
// catalogue's metadata stream, and its text where LiveDoc can read it.
import { PdfRef, PdfStream, type PDF } from '@libpdf/core';
import { PDF_XMP_MAX_BYTES } from '../limits';

/** The catalogue's metadata stream; null where it has none. */
export function metadataOf(pdf: PDF): PdfStream | null {
  const entry = pdf.getCatalog().get('Metadata');
  const stream = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
  return stream instanceof PdfStream ? stream : null;
}

/** The XMP metadata as text: null where there is none; undefined where it is too large or no UTF-8 text. */
export function xmpTextOf(pdf: PDF): string | null | undefined {
  const stream = metadataOf(pdf);
  if (!stream) return null;
  try {
    const bytes = stream.getDecodedData();
    if (bytes.length > PDF_XMP_MAX_BYTES) return undefined;
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return undefined;
  }
}
