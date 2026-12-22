'use client';

// A PDF document's first pages (docs/specs/035-pdf-documents/performance.md "The first pages"): its name, Back and its
// pages, shown before the rest of the surface has loaded, and the workspace (PdfDocumentSurface.tsx) mounted under
// them once it is in, which takes over the engine with the file open in it. This is what the editor loads for a PDF
// tab; its own code is held to a budget, so nothing the workspace alone needs is imported here.
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { OfficeOpeningTitleRow } from '@/components/office/OfficeOpeningTitleRow';
import { debugLog } from '@/lib/debug-log';
import { openedContentComing } from '@/lib/open-path/opened-content';
import { readOfficePanelWidth, readOpenPanels } from '@/lib/office/office-panel-store';
import { OFFICE_LEFT_PANEL_WIDTH } from '@/lib/office/office-panels';
import { watchPdfHandOver, workspacePagesIn } from '@/lib/pdf-document/pdf-hand-over';
import { PDF_PANELS } from '@/lib/pdf-document/pdf-panel-specs';
import { usePdfFirstPages, type PdfWorkspaceDue } from '@/lib/pdf-document/usePdfFirstPages';
import { loadedPdfWorkspace } from '@/lib/surface-code';
import type { PdfDocumentSurface } from './PdfDocumentSurface';
import { PdfFirstPagesView } from './PdfFirstPagesView';
import { PdfOpeningPage } from './PdfOpeningPage';

type PdfSurfaceProps = ComponentProps<typeof PdfDocumentSurface>;

// The rail beside the pages (OfficePanelRail.tsx), and a panel remembered open on a side: their places, empty.
const PLACE = 'shrink-0 border-(--office-line) bg-(--office-chrome) phone:hidden';

export function PdfFirstPages(props: PdfSurfaceProps) {
  // Another PDF was open before this one: the workspace opens it itself, with nothing to load first.
  const [Workspace] = useState(loadedPdfWorkspace);
  return Workspace ? <Workspace {...props} /> : <PdfFirstPagesThenWorkspace {...props} />;
}

function PdfFirstPagesThenWorkspace(props: PdfSurfaceProps) {
  const { scope, home = 'room', documentName, chrome } = props;
  const root = useRef<HTMLDivElement | null>(null);
  const first = useRef<HTMLDivElement | null>(null);
  const row = useRef<HTMLDivElement | null>(null);
  // Keeps the place a person scrolled to for the workspace, which opens on it; false where they stayed at the start.
  const keepPlace = useRef<() => boolean>(() => false);
  const [gone, setGone] = useState(false);
  const [open] = useState(() => readOpenPanels('PdfDocument', PDF_PANELS));
  const kept = useRef(false);
  const focused = useRef(false);

  // The place is kept before the workspace is drawn for the first time: it reads the view it opens on as it mounts.
  const onMounting = useCallback((due: PdfWorkspaceDue) => {
    kept.current = keepPlace.current();
    // The first pages are drawn until the workspace is.
    focused.current = first.current!.contains(document.activeElement);
    if (due === 'nothing-to-show') setGone(true);
  }, []);
  const { early, pages, Workspace, failure, onDrawn } = usePdfFirstPages(scope, home, onMounting);

  // Until the workspace shows, what is fetched ahead for other surfaces waits: the engine has the network to itself.
  useEffect(() => (gone ? undefined : openedContentComing()), [gone]);

  const lying = Workspace !== null && !gone;
  useEffect(() => {
    if (!lying || !root.current || !row.current) return;
    return watchPdfHandOver(root.current, row.current, (by) => {
      debugLog(`[pdf] first-pages-gone by=${by} kept=${kept.current ? 'yes' : 'no'}`);
      if (focused.current && root.current)
        workspacePagesIn(root.current)?.focus({ preventScroll: true });
      setGone(true);
    });
  }, [lying]);

  const onPlace = useCallback((keep: () => boolean) => {
    keepPlace.current = keep;
  }, []);

  // As the surface's own code that cannot load: the host's "This tab couldn't load."
  if (failure) throw failure.error;
  return (
    <div ref={root} className="relative flex min-h-0 flex-1 flex-col">
      {Workspace && early ? <Workspace {...props} early={early.deps} /> : null}
      {gone ? null : (
        <div
          ref={first}
          data-pdf-first-pages=""
          // Under a person's hands is the workspace: the first pages are a picture over it, for nobody to reach.
          inert={lying}
          className={`office-shell flex flex-col ${
            lying ? 'pointer-events-none absolute inset-0' : 'min-h-0 flex-1 bg-(--office-ground)'
          }`}
        >
          <div className={lying ? 'invisible' : undefined}>
            <OfficeOpeningTitleRow name={documentName} format="PDF" chrome={chrome} />
          </div>
          <div ref={row} className="flex min-h-0 flex-1">
            <div aria-hidden className={`${PLACE} w-12 border-r`} />
            {open.left ? (
              <div
                aria-hidden
                className={`${PLACE} border-r`}
                style={{ width: OFFICE_LEFT_PANEL_WIDTH }}
              />
            ) : null}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-(--office-ground)">
              {pages?.shown ? (
                <PdfFirstPagesView
                  tabId={scope.tabId}
                  pages={pages.pages}
                  engine={pages.engine}
                  onDrawn={onDrawn}
                  onPlace={onPlace}
                />
              ) : (
                <PdfOpeningPage />
              )}
            </div>
            {open.right ? (
              <div
                aria-hidden
                className={`${PLACE} border-l`}
                style={{ width: readOfficePanelWidth() }}
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
