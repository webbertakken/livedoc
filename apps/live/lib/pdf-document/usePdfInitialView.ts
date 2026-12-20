'use client';

// The initial view honoured (docs/specs/035-pdf-documents/document-tools.md "Initial view": LiveDoc honours): where a
// PDF opens afresh, its initial page and zoom, the live changes over the file's, once the document is ready; never a
// tab shown again on its kept view, and never once the person has moved off the first page.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { InitialView, PdfLiveChanges } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { pdfInitialZoom } from './pdf-initial-view';
import type { PdfZoom } from './pdf-view';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

type Viewer = {
  readonly opensAfresh: boolean;
  readonly page: number;
  readonly openAt: (index: number, zoom: PdfZoom) => void;
};

export function usePdfInitialView(ready: Ready | null, viewer: Viewer): void {
  const latest = useRef(viewer);
  const shown = useRef(ready);
  useLayoutEffect(() => {
    latest.current = viewer;
    shown.current = ready;
  });
  const asked = useRef(false);
  // A later ready (pages labelled, a binding replaced) keeps the one question asked; only leaving drops its answer.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  useEffect(() => {
    if (!ready || asked.current || !latest.current.opensAfresh) return;
    asked.current = true;
    ready.engine.documentInitialView().then(
      (read) => {
        const now = shown.current;
        if (gone.current || !read || !now || latest.current.page !== 0) return;
        const view = InitialView.shown(read, PdfLiveChanges.initialView(now.binding.doc));
        const index = Math.max(
          0,
          now.pages.findIndex((page) => page.name === view.page),
        );
        const zoom = pdfInitialZoom(view.zoom);
        if (index === 0 && zoom === 'fit-width') return;
        debugLog(`[pdf] initial-view page=${index + 1} zoom=${view.zoom}`);
        latest.current.openAt(index, zoom);
      },
      (error: unknown) => debugLog('[pdf] initial-view-failed', String(error)),
    );
  }, [ready]);
}
