'use client';

// File > Download's dialogs on a PDF's surface (docs/specs/035-pdf-documents/files-print-and-sync.md "Downloading"):
// the recognised words asked about (scans.md "Writing it into the file"), PDF, pages… and Pages as pictures….
import type { PdfDownloads } from '@/lib/pdf-document/usePdfDownloads';
import { PdfDownloadPagesDialog } from './PdfDownloadPagesDialog';
import { PdfDownloadPicturesDialog } from './PdfDownloadPicturesDialog';
import { PdfDownloadRecognisedDialog } from './PdfDownloadRecognisedDialog';

export function PdfDownloadDialogs({
  downloads,
  current,
  labels,
}: {
  downloads: PdfDownloads;
  // The page in view, by its index; and each page's label, null where it has none.
  current: number;
  labels: readonly (string | null)[];
}) {
  return (
    <>
      <PdfDownloadRecognisedDialog asked={downloads.recognised} />
      <PdfDownloadPagesDialog
        {...downloads.pages}
        count={labels.length}
        current={current}
        labels={labels}
      />
      <PdfDownloadPicturesDialog
        {...downloads.pictures}
        count={labels.length}
        current={current}
        labels={labels}
      />
    </>
  );
}
