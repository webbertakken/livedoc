'use client';

// "Undo" (docs/specs/035-pdf-documents/live-editing-and-storage.md "Undo"): a step undone or redone shows the page it was
// made on, where that page is in this file.
import { useEffect } from 'react';
import type { PageInfo } from '@livedoc/pdf-documents';
import type { PdfUndo } from './pdf-undo';

export function usePdfUndoReturn(
  undo: Pick<PdfUndo, 'onReturn'> | null,
  pages: readonly PageInfo[] | null,
  showPage: (index: number) => void,
): void {
  useEffect(
    () =>
      undo?.onReturn((place) => {
        const at = (pages ?? []).findIndex((page) => page.name === place.page);
        if (at >= 0) showPage(at);
      }),
    [undo, pages, showPage],
  );
}
