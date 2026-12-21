// Another kind's PDF kept as a PDF document (docs/specs/035-pdf-documents/files-print-and-sync.md "Other kinds meeting
// a PDF"): the PDF its Download as PDF writes, its Subject naming the source, stored as a new PDF document named as
// the source, kept where the source is, in the folder the person's new documents go to. A copy: later changes to the
// source do not reach it. What stores the file loads with the first copy kept.
import type { openPdfFile, OpenedPdf } from './open-pdf-file';

export const KEEP_PDF_COPY_ITEM = 'keep-pdf-copy';
export const KEEP_PDF_COPY_LABEL = 'Keep a PDF copy in LiveDoc';
export const KEEP_PDF_FAILED_COPY = 'The PDF copy couldn’t be kept. Try again.';
export const keptCopy = (name: string) => `Kept a PDF copy of “${name}”.`;

/** The copy's Subject: the source's name and its address in LiveDoc. */
export const pdfCopySubject = (name: string, documentId: string, origin: string): string =>
  `Made from ${name} (${origin}/document/${documentId})`;

/** The source a copy is kept of: whose, its name, and whether it is kept in This Browser. */
export type PdfCopySource = {
  readonly ownerId: string;
  readonly name: string;
  readonly local: boolean;
};

/** Stores the PDF as a new PDF document named as its source, kept where the source is. */
export async function keepPdfCopy(
  bytes: Uint8Array<ArrayBuffer>,
  source: PdfCopySource,
  keep?: typeof openPdfFile,
): Promise<OpenedPdf> {
  const store = keep ?? (await import('./open-pdf-file')).openPdfFile;
  return store(
    source.ownerId,
    { name: `${source.name}.pdf`, size: bytes.byteLength, arrayBuffer: async () => bytes.buffer },
    undefined,
    source.local ? 'browser' : 'livedoc',
  );
}
