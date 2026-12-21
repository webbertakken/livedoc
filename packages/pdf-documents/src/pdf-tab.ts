// A new PDF document's one tab (docs/specs/035-pdf-documents/files-print-and-sync.md "Opening"; agents.md
// "Importing"): named after the file it came from, naming its stored file and size, and holding nothing else. The
// editor's arrivals and the agents' imports make it alike.
import { truncateName, type BlobKey, type Tab } from '@livedoc/document';

export const UNTITLED_PDF = 'Untitled PDF';

/** The document's name from the file's: its name without the extension, within a name's length. */
export function pdfNameFromFile(fileName: string): string {
  return truncateName(fileName.replace(/\.[^.]+$/, '')) || UNTITLED_PDF;
}

/** The PDF tab a new document is made with: it names its stored file, and holds nothing else. */
export function newPdfTab(id: string, name: string, blob: BlobKey, size: number): Tab {
  return { id, name, kind: 'pdf', elements: [], blob, size };
}
