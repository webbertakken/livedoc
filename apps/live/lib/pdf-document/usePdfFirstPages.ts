'use client';

// A PDF opened by its first pages (docs/specs/035-pdf-documents/performance.md "The first pages"): the PDF opened early,
// what there is to show of it, and the workspace's code, asked for once nothing of the open needs the network any
// more: with the file open in the engine, or as soon as it is known that the first pages have nothing to show. The
// workspace is due once page one is drawn, once it has waited long enough for it, or at once with nothing to show.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PdfDocumentScope } from '@/lib/api/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { loadPdfWorkspace } from '@/lib/surface-code';
import { pdfDocumentDeps } from './pdf-document-deps';
import { pdfEarlyOpen, type PdfEarlyOpen, type PdfEarlyPages } from './pdf-early-open';
import { startPdfEngineWorker } from './pdf-engine-client';
import type { PdfHome } from './pdf-home';
import { PDF_ROOM_READS, type PdfReads } from './pdf-room-reads';

/**
 * How long the workspace waits for page one to be drawn once the file is open, so its first render never delays the
 * picture of a page that draws at once; a page that takes longer (a plan of a million lines) never keeps the menus
 * away. Safe range: 100 to 1,000 ms.
 */
export const PDF_FIRST_PAGE_WAIT_MS = 300;

// This Browser's reads bring the live changes' code with them: loaded beside the engine, for its own PDFs alone.
const thisBrowserReads = () => import('./pdf-home').then((m) => m.pdfReadsOf('this-browser'));
const READS: Record<PdfHome, PdfReads> = {
  room: PDF_ROOM_READS,
  'this-browser': {
    loadState: async (scope) => (await thisBrowserReads()).loadState(scope),
    readBlob: async (scope, key) => (await thisBrowserReads()).readBlob(scope, key),
  },
};

/** What the workspace mounts on: page one drawn, page one waited for long enough, or nothing to show before it. */
export type PdfWorkspaceDue = 'drawn' | 'wait' | 'nothing-to-show';
export type PdfWorkspace = Awaited<ReturnType<typeof loadPdfWorkspace>>;

export type PdfFirstPagesOpen = {
  readonly early: PdfEarlyOpen | null;
  /** What there is to show; null until it is known. */
  readonly pages: PdfEarlyPages | null;
  /** The workspace, once its code is in and it is due. */
  readonly Workspace: PdfWorkspace | null;
  /** The workspace's code could not load. */
  readonly failure: { readonly error: unknown } | null;
  /** The first of the pages is on its canvas, or cannot be drawn. */
  readonly onDrawn: (page: number) => void;
};

/** `onMounting`: the workspace is about to be drawn for the first time, and what it was due on. */
export function usePdfFirstPages(
  scope: PdfDocumentScope,
  home: PdfHome,
  onMounting: (due: PdfWorkspaceDue) => void,
): PdfFirstPagesOpen {
  const { ownerId, documentId, tabId, shareCode } = scope;
  const [early, setEarly] = useState<PdfEarlyOpen | null>(null);
  const [pages, setPages] = useState<PdfEarlyPages | null>(null);
  const [Workspace, setWorkspace] = useState<PdfWorkspace | null>(null);
  const [failure, setFailure] = useState<PdfFirstPagesOpen['failure']>(null);
  const [started] = useState(() => performance.now());
  const since = useCallback(() => Math.round(performance.now() - started), [started]);
  const latest = useRef(onMounting);
  useLayoutEffect(() => {
    latest.current = onMounting;
  });
  // The two the workspace waits for, whichever comes last mounting it.
  const code = useRef<PdfWorkspace | null>(null);
  const due = useRef<PdfWorkspaceDue | null>(null);
  const mounted = useRef(false);
  const mountOnceReady = useCallback(() => {
    const [ready, why] = [code.current, due.current];
    if (mounted.current || !ready || !why) return;
    mounted.current = true;
    debugLog(`[pdf] workspace-mounted by=${why} ms=${since()}`);
    latest.current(why);
    setWorkspace(() => ready);
  }, [since]);
  const dueNow = useCallback(
    (why: PdfWorkspaceDue) => {
      if (due.current) return;
      due.current = why;
      mountOnceReady();
    },
    [mountOnceReady],
  );

  useEffect(() => {
    // Who the person is may be known only after the PDF opened: the workspace then reads it again by itself, and
    // before it is there, what the first open was due on says nothing of this one.
    if (mounted.current) return;
    due.current = null;
    let gone = false;
    let waited: ReturnType<typeof setTimeout> | undefined;
    const opening = pdfEarlyOpen(
      { ownerId, documentId, tabId, shareCode },
      pdfDocumentDeps(READS[home], startPdfEngineWorker),
    );
    const run = async () => {
      setEarly(opening);
      const told = await opening.pages;
      if (gone) return;
      const why = told.shown ? 'open' : told.why;
      debugLog(`[pdf] first-pages shown=${told.shown ? 'yes' : 'no'} why=${why} ms=${since()}`);
      setPages(told);
      if (told.shown) waited = setTimeout(() => dueNow('wait'), PDF_FIRST_PAGE_WAIT_MS);
      else dueNow('nothing-to-show');
      try {
        const loaded = await loadPdfWorkspace();
        if (gone) return;
        code.current = loaded;
        mountOnceReady();
      } catch (error) {
        if (!gone) setFailure({ error });
      }
    };
    void run();
    return () => {
      gone = true;
      clearTimeout(waited);
      opening.end();
    };
  }, [ownerId, documentId, tabId, shareCode, home, since, dueNow, mountOnceReady]);

  const onDrawn = useCallback(
    (page: number) => {
      debugLog(`[pdf] first-page-drawn page=${page} ms=${since()}`);
      dueNow('drawn');
    },
    [since, dueNow],
  );
  return { early, pages, Workspace, failure, onDrawn };
}
