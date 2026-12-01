// A PDF with another's pages after its own (docs/specs/035-pdf-documents/files-print-and-sync.md "Printing": a comments
// summary's pages follow the pages printed, in the one file the browser is handed). The bytes handed in are never
// touched.
import { PDF } from '@libpdf/core';
import { openWriter } from './writer';

/** `first`'s pages, then every page of `more`, as a new PDF; null where either cannot be read. */
export async function appendPdf(
  first: Uint8Array,
  more: Uint8Array,
  password: string | null,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const pdf = await openWriter(first, password);
  if (!pdf) return null;
  try {
    const after = await PDF.load(more);
    await pdf.copyPagesFrom(
      after,
      after.getPages().map((_, at) => at),
    );
    return (await pdf.save()) as Uint8Array<ArrayBuffer>;
  } catch {
    return null;
  }
}
