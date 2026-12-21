'use client';

// A PDF dropped on a PDF's pages (docs/specs/035-pdf-documents/files-print-and-sync.md "From an open PDF document"):
// asked, in a dialog named for the file, whether to open it as a new document or, for whoever may insert pages
// there, to insert its pages beside the page dropped on. Of several files the first PDF is taken. A drop of files
// holding no PDF is left to what else takes it (a picture is Editing's own), and never to the browser, which would
// leave LiveDoc.
import { useCallback, useEffect, useState } from 'react';
import { debugLog } from '@/lib/debug-log';
import { isPdfFile, openPdfAsDocument, type OpenFrom } from './open-pdf-as-document';

/** The PDF dropped, and the page it was dropped on, by index. */
type Dropped = { readonly file: File; readonly page: number };

export type PdfPagesDrop = {
  /** The PDF being asked about; null where none is. */
  readonly dropped: Dropped | null;
  /** Insert its pages here is offered: this person may insert pages here now. */
  readonly mayInsert: boolean;
  readonly openAsDocument: () => void;
  readonly insertHere: () => void;
  readonly cancel: () => void;
};

/** Whether a drag holds files: the pages take any, so the browser never opens one itself. */
const holdsFiles = (event: DragEvent): boolean =>
  [...(event.dataTransfer?.types ?? [])].includes('Files');

export function usePdfPagesDrop({
  pagesElement,
  from,
  insert,
  onProblem,
}: {
  // The pages' scroller; null until drawn.
  pagesElement: HTMLElement | null;
  // The document open; null where a new document cannot be made from here.
  from: OpenFrom | null;
  // Pages > Insert's From a PDF…: whether it is offered, and the file dropped inserted beside a page.
  insert: { readonly offered: boolean; readonly insertDropped: (page: number, file: File) => void };
  onProblem: (problem: string | null) => void;
}): PdfPagesDrop {
  const [dropped, setDropped] = useState<Dropped | null>(null);

  useEffect(() => {
    if (!pagesElement) return undefined;
    const onDragOver = (event: DragEvent) => {
      if (!holdsFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer && event.dataTransfer.dropEffect === 'none')
        event.dataTransfer.dropEffect = 'copy';
    };
    const onDrop = (event: DragEvent) => {
      if (!holdsFiles(event)) return;
      // Never the browser's: it would open the file in LiveDoc's place.
      event.preventDefault();
      const file = [...(event.dataTransfer?.files ?? [])].find(isPdfFile);
      if (!file) return;
      const shown = (event.target as Element | null)?.closest<HTMLElement>('[data-pdf-page]');
      const page = shown ? Number(shown.dataset.pdfPage) - 1 : 0;
      debugLog(`[pdf] pages-drop page=${page + 1}`);
      setDropped({ file, page });
    };
    pagesElement.addEventListener('dragover', onDragOver);
    pagesElement.addEventListener('drop', onDrop);
    return () => {
      pagesElement.removeEventListener('dragover', onDragOver);
      pagesElement.removeEventListener('drop', onDrop);
    };
  }, [pagesElement]);

  const cancel = useCallback(() => setDropped(null), []);
  const openAsDocument = useCallback(() => {
    setDropped(null);
    if (!dropped || !from) return;
    onProblem(null);
    void openPdfAsDocument(dropped.file, from, 'drop').then((problem) => {
      if (problem) onProblem(problem);
    });
  }, [dropped, from, onProblem]);
  const insertHere = useCallback(() => {
    setDropped(null);
    if (dropped) insert.insertDropped(dropped.page, dropped.file);
  }, [dropped, insert]);

  return { dropped, mayInsert: insert.offered, openAsDocument, insertHere, cancel };
}
