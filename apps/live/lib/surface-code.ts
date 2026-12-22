// Each surface's code (docs/specs/006-document/kinds-outside-the-canvas.md "The surface"): one loader per surface,
// which its host mounts through and the open path asks for as soon as it knows the opened tab's surface
// (lib/open-path/early-document-reads.ts), so the chunk asked early is the one the host mounts. Each is asked once the
// page's own scripts are in (lib/open-path/page-scripts.ts).
import type { ComponentProps, ComponentType } from 'react';
import type { TabSurface } from '@livedoc/document';
import type { PdfDocumentSurface } from '@/components/pdf-document/PdfDocumentSurface';
import type { PdfFirstPages } from '@/components/pdf-document/PdfFirstPages';
import type { SpreadsheetSurface } from '@/components/spreadsheet/SpreadsheetSurface';
import type { TextDocumentSurface } from '@/components/text-document/TextDocumentSurface';
import { debugLog } from '@/lib/debug-log';
import { afterPageScripts } from '@/lib/open-path/page-scripts';
import { reportTabCodeFailure, type TabCodeKind } from '@/lib/tab-code-failure';

type Surfaces = {
  'text-document': typeof TextDocumentSurface;
  spreadsheet: typeof SpreadsheetSurface;
  pdf: typeof PdfFirstPages;
};

// Each surface's code as the open path asks it ahead of the host: a failure there is only logged, the host asks again.
const LOAD_SURFACE: {
  [S in TabSurface]: () => Promise<ComponentType<ComponentProps<Surfaces[S]>>>;
} = {
  'text-document': () =>
    afterPageScripts(() => import('@/components/text-document/TextDocumentSurface')).then(
      (m) => m.TextDocumentSurface,
    ),
  spreadsheet: () =>
    afterPageScripts(() => import('@/components/spreadsheet/SpreadsheetSurface')).then(
      (m) => m.SpreadsheetSurface,
    ),
  pdf: () =>
    afterPageScripts(() => import('@/components/pdf-document/PdfFirstPages')).then(
      (m) => m.PdfFirstPages,
    ),
};

const KIND_OF: Record<TabSurface, TabCodeKind> = {
  'text-document': 'Text',
  spreadsheet: 'Sheet',
  pdf: 'Pdf',
};

// What a host mounts through: a load that fails is recorded (lib/tab-code-failure.ts), then thrown to the host.
function recorded<T>(surface: TabSurface, load: () => Promise<T>): () => Promise<T> {
  return () =>
    load().catch((error: unknown) => {
      reportTabCodeFailure(KIND_OF[surface], error);
      throw error;
    });
}

export const SURFACE_CODE: typeof LOAD_SURFACE = {
  'text-document': recorded('text-document', LOAD_SURFACE['text-document']),
  spreadsheet: recorded('spreadsheet', LOAD_SURFACE.spreadsheet),
  pdf: recorded('pdf', LOAD_SURFACE.pdf),
};

// A PDF's workspace, behind its first pages (docs/specs/035-pdf-documents/performance.md "The first pages").
let pdfWorkspace: typeof PdfDocumentSurface | null = null;

/** Loads a PDF's workspace; a load that fails is recorded as the surface's own, then thrown. */
export const loadPdfWorkspace: () => Promise<typeof PdfDocumentSurface> = recorded('pdf', () =>
  import('@/components/pdf-document/PdfDocumentSurface').then(
    (m) => (pdfWorkspace = m.PdfDocumentSurface),
  ),
);

/** The PDF workspace where its code is in already; null until then. */
export const loadedPdfWorkspace = (): typeof PdfDocumentSurface | null => pdfWorkspace;

/** Asks for a surface's code ahead of its host; a load that fails is the host's to show when it mounts. */
export function loadSurfaceCode(surface: TabSurface, reason: 'open'): void {
  debugLog(`[surface-code] load surface=${surface} reason=${reason}`);
  LOAD_SURFACE[surface]().catch((error: unknown) =>
    debugLog(`[surface-code] failed surface=${surface} error=${String(error)}`),
  );
}
