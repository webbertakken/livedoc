// A PDF taken from inside an open document (docs/specs/035-pdf-documents/files-print-and-sync.md "From an open PDF
// document", "Opening"): File > Open's Upload in a PDF document or a spreadsheet, or a PDF dropped on a PDF's pages
// and opened as a new document. It becomes a new PDF document filed beside the one open, kept where that one is, and
// opens in its place; a guest's stays in this browser wherever the one open is (docs/specs/006-document/
// offline-mode.md "What is made from a document"). What reads, hashes and sends the file loads with the first PDF taken.
import { assignAppLocation } from '@/lib/app-location';
import { debugLog } from '@/lib/debug-log';
import { saveLocationOfNew } from '@/lib/new-document/new-document-location';
import { track } from '@/lib/telemetry';
import { PDF_TAB_ACCEPT } from './pdf-tab-from-file';

/** (default) Said where the PDF could not be stored at all (the network, or the code that stores it). */
export const OPEN_PDF_FAILED = "This PDF couldn't be opened. Try again.";

/** Whether a file is named or typed as a PDF: File > Open hands it to the PDF opener, not the kind's own. */
export const isPdfFile = (file: Pick<File, 'name' | 'type'>): boolean =>
  file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

/** What File > Open's chooser takes besides a kind's own files. */
export { PDF_TAB_ACCEPT as PDF_OPEN_ACCEPT };

/** The document open: whose it is, which, and where it is kept. */
export type OpenFrom = {
  readonly ownerId: string;
  readonly documentId: string;
  readonly thisBrowser: boolean;
};

/**
 * Makes a PDF document of the file beside the one open and opens it; answers what to say where it could not be,
 * null where it opened. `way` is how it came: File > Open, or a drop on a PDF's pages.
 */
export async function openPdfAsDocument(
  file: File,
  from: OpenFrom,
  way: 'open' | 'drop',
): Promise<string | null> {
  try {
    const { openPdfFile, PDF_ARRIVAL_COPY } = await import('./open-pdf-file');
    const opened = await openPdfFile(
      from.ownerId,
      file,
      { beside: from.documentId },
      saveLocationOfNew(from.ownerId, from.thisBrowser),
    );
    debugLog(`[pdf] opened-from way=${way} ok=${opened.ok}`);
    if (!opened.ok) return PDF_ARRIVAL_COPY[opened.refusal];
    if (way === 'open') track('Pdf', 'Imported', 'Open');
    else track('Pdf', 'Imported', 'PagesDrop');
    assignAppLocation(`/document/${opened.documentId}`);
    return null;
  } catch (error) {
    debugLog(`[pdf] opened-from way=${way} ok=false`, String(error));
    return OPEN_PDF_FAILED;
  }
}
