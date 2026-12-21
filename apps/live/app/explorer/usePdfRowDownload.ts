'use client';

// The row menu's Download of a PDF document (docs/specs/035-pdf-documents/starting-and-finding.md "Finding it"): offered
// on a row of the reader's own or team documents made as a PDF document, it saves the PDF as File > Download > PDF does.
// What makes the file loads only when one is asked for, never with the Explorer.
import { useCallback } from 'react';
import { useToast } from '@/hooks/ui/useToast';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import type { PaneDocument } from './views';

/** (default) Said while the PDF is made, as File > Download says it for a large one. */
export const ROW_DOWNLOAD_PREPARING_COPY = 'Preparing the PDF…';

/** Downloads the row's PDF; null where the row offers no Download. */
export function usePdfRowDownload(
  document: PaneDocument,
  ownerId: string | null,
): (() => void) | null {
  const toast = useToast();
  const download = useCallback(async () => {
    if (!ownerId) return;
    toast.info(ROW_DOWNLOAD_PREPARING_COPY);
    try {
      const { pdfRowDownload, browserPdfRowDownloadDeps } =
        await import('@/lib/pdf-document/pdf-row-download');
      const made = await pdfRowDownload(document, ownerId, await browserPdfRowDownloadDeps());
      if (!made.ok) return toast.error(made.say);
      downloadBlob(new Blob([made.bytes], { type: 'application/pdf' }), made.fileName);
      track('Pdf', 'Exported', 'Pdf');
    } catch (error) {
      console.warn('[pdf] download failed as=pdf where=row', String(error));
      toast.error("This PDF couldn't be written. Your changes are safe.");
    }
  }, [document, ownerId, toast]);
  if (document.tabKind !== 'pdf' || document.shared || !ownerId) return null;
  return () => void download();
}
