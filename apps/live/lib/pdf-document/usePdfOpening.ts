'use client';

// Opening a PDF from an open PDF document (docs/specs/035-pdf-documents/files-print-and-sync.md "From an open PDF
// document"): File > Open, the shell's Open a file dialog taking a `.pdf`; and a PDF dropped on the pages, asked
// about (usePdfPagesDrop.ts). Each PDF taken becomes a new PDF document beside this one and opens in its place.
import { useMemo } from 'react';
import type { OfficeFileOpening } from '@/components/office/useOfficeOpening';
import { openPdfAsDocument, PDF_OPEN_ACCEPT, type OpenFrom } from './open-pdf-as-document';
import type { PdfHome } from './pdf-home';
import { usePdfPagesDrop, type PdfPagesDrop } from './usePdfPagesDrop';

/** What File > Open's Upload says it takes. */
export const PDF_OPEN_FORMATS = 'PDF files';

export function usePdfOpening({
  ownerId,
  documentId,
  home,
  pagesElement,
  insert,
  onProblem,
}: {
  ownerId: string;
  documentId: string;
  home: PdfHome;
  pagesElement: HTMLElement | null;
  insert: Parameters<typeof usePdfPagesDrop>[0]['insert'];
  onProblem: (problem: string | null) => void;
}): { opening: OfficeFileOpening; drop: PdfPagesDrop } {
  const from = useMemo<OpenFrom>(
    () => ({ ownerId, documentId, thisBrowser: home === 'this-browser' }),
    [ownerId, documentId, home],
  );
  const opening = useMemo<OfficeFileOpening>(
    () => ({
      accept: PDF_OPEN_ACCEPT,
      dialog: { ownerId, currentId: documentId, formats: PDF_OPEN_FORMATS },
      onFile: (file) => {
        onProblem(null);
        void openPdfAsDocument(file, from, 'open').then((problem) => {
          if (problem) onProblem(problem);
        });
      },
    }),
    [ownerId, documentId, from, onProblem],
  );
  const drop = usePdfPagesDrop({ pagesElement, from, insert, onProblem });
  return { opening, drop };
}
