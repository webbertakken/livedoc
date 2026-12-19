'use client';

// What a PDF surface's title row runs (docs/specs/035-pdf-documents/reading-surface.md "The menus"): each slice's
// actions, merged in one order, a later slice's item over an earlier's. The mode switch, Download and what needs no
// pages come first; what reads the pages joins once they are ready; Undo and Redo only while marks may change.
import { useMemo } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { DOWNLOAD_PDF, DOWNLOAD_PDF_FLATTENED, GO_TO_PAGE, REDO, UNDO } from './pdf-menus';
import { OPEN_LEFT_PANEL } from './pdf-shortcuts';
import type { PdfUndo, PdfUndoState } from './pdf-undo';

export type PdfSurfaceActionSlices = {
  mode: OfficeActions;
  /** Download, with or without the fields flattened; null until a stored file is known. */
  download: ((as?: 'flattened') => Promise<void>) | null;
  /** The pages are ready. */
  ready: boolean;
  summary: OfficeActions;
  flatten: OfficeActions;
  certificate: OfficeActions;
  timeStamp: OfficeActions;
  view: OfficeActions;
  /** The panels' items; null in Read mode, where the panels are hidden and their keys do nothing. */
  panels: OfficeActions | null;
  revealLeft: () => void;
  history: OfficeActions;
  reading: OfficeActions;
  printing: OfficeActions;
  readMode: OfficeActions;
  darkPages: OfficeActions;
  fullScreen: OfficeActions;
  tools: OfficeActions;
  selection: OfficeActions;
  restyle: OfficeActions;
  /**
   * The caret's text box's formats and the selected picture's or shape's, over a Text mark's alignment and the marks'
   * turns while a caret stands in a box or an object is selected.
   */
  text: OfficeActions;
  lines: OfficeActions;
  properties: OfficeActions;
  /** File > Properties, the document's own (document-tools.md "Properties"). */
  documentProperties: OfficeActions;
  turns: OfficeActions;
  threads: OfficeActions;
  filters: OfficeActions;
  fields: OfficeActions;
  /** The pages' own operations, an Editor's in Editing (organising-pages.md). */
  pages: OfficeActions;
  focusPageField: () => void;
  /** This person's undo; null while marks may not change. */
  undo: PdfUndo | null;
  steps: PdfUndoState;
};

export function usePdfSurfaceActions({
  mode,
  download,
  ready,
  summary,
  flatten,
  certificate,
  timeStamp,
  view,
  panels,
  revealLeft,
  history,
  reading,
  printing,
  readMode,
  darkPages,
  fullScreen,
  tools,
  selection,
  restyle,
  text,
  lines,
  properties,
  documentProperties,
  turns,
  threads,
  filters,
  fields,
  pages,
  focusPageField,
  undo,
  steps,
}: PdfSurfaceActionSlices): OfficeActions {
  return useMemo(
    () => ({
      ...mode,
      ...(download
        ? {
            [DOWNLOAD_PDF]: { run: () => void download() },
            [DOWNLOAD_PDF_FLATTENED]: { run: () => void download('flattened') },
          }
        : {}),
      ...(ready ? summary : {}),
      ...flatten,
      ...certificate,
      ...timeStamp,
      ...(ready
        ? {
            ...view,
            ...(panels ? { ...panels, [OPEN_LEFT_PANEL]: { run: revealLeft } } : {}),
            ...history,
            ...reading,
            ...printing,
            ...readMode,
            ...darkPages,
            ...fullScreen,
            ...tools,
            ...selection,
            ...restyle,
            ...lines,
            ...properties,
            ...documentProperties,
            ...turns,
            // After the marks' own: Format > Rotate and Flip turn the caret's box or the selected object in Editing.
            ...text,
            ...threads,
            ...filters,
            ...fields,
            ...pages,
            [GO_TO_PAGE]: { run: focusPageField },
          }
        : {}),
      ...(undo
        ? {
            [UNDO]: {
              run: () => {
                track('Pdf', 'Undone');
                undo.undo();
              },
              disabled: !steps.canUndo,
            },
            [REDO]: {
              run: () => {
                track('Pdf', 'Redone');
                undo.redo();
              },
              disabled: !steps.canRedo,
            },
          }
        : {}),
    }),
    [
      mode,
      download,
      ready,
      summary,
      flatten,
      certificate,
      timeStamp,
      view,
      panels,
      revealLeft,
      history,
      reading,
      printing,
      readMode,
      darkPages,
      fullScreen,
      tools,
      selection,
      restyle,
      text,
      lines,
      properties,
      documentProperties,
      turns,
      threads,
      filters,
      fields,
      pages,
      focusPageField,
      undo,
      steps,
    ],
  );
}
