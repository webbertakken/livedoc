// Each surface's code (docs/specs/006-document/kinds-outside-the-canvas.md "The surface"): one loader per surface,
// which its host mounts through and the open path asks for as soon as it knows the opened tab's surface
// (lib/open-path/early-document-reads.ts), so the chunk asked early is the one the host mounts. Each is asked once the
// page's own scripts are in (lib/open-path/page-scripts.ts).
import type { ComponentProps, ComponentType } from 'react';
import type { TabSurface } from '@livedoc/document';
import type { PdfDocumentSurface } from '@/components/pdf-document/PdfDocumentSurface';
import type { SpreadsheetSurface } from '@/components/spreadsheet/SpreadsheetSurface';
import type { TextDocumentSurface } from '@/components/text-document/TextDocumentSurface';
import { debugLog } from '@/lib/debug-log';
import { afterPageScripts } from '@/lib/open-path/page-scripts';

type Surfaces = {
  'text-document': typeof TextDocumentSurface;
  spreadsheet: typeof SpreadsheetSurface;
  pdf: typeof PdfDocumentSurface;
};

export const SURFACE_CODE: {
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
    afterPageScripts(() => import('@/components/pdf-document/PdfDocumentSurface')).then(
      (m) => m.PdfDocumentSurface,
    ),
};

/** Asks for a surface's code ahead of its host; a load that fails is the host's to show when it mounts. */
export function loadSurfaceCode(surface: TabSurface, reason: 'open'): void {
  debugLog(`[surface-code] load surface=${surface} reason=${reason}`);
  SURFACE_CODE[surface]().catch((error: unknown) =>
    debugLog(`[surface-code] failed surface=${surface} error=${String(error)}`),
  );
}
