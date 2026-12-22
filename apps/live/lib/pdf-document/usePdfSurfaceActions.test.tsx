// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import { REDO, UNDO } from './pdf-menus';
import { PDF_UNDO_REPLACED_HINT, pdfUndo, type PdfUndoState } from './pdf-undo';
import { usePdfSurfaceActions, type PdfSurfaceActionSlices } from './usePdfSurfaceActions';

// docs/specs/035-pdf-documents/live-editing-and-storage.md "Undo": a replacement of the stored file ends the steps
// before it, and Undo is dimmed with "Changes before this point are in version history."

const NONE = {};

function actionsWith(steps: PdfUndoState) {
  const slices: PdfSurfaceActionSlices = {
    ...{
      mode: NONE,
      downloads: NONE,
      ready: true,
      summary: NONE,
      flatten: NONE,
      certificate: NONE,
    },
    ...{ timeStamp: NONE, view: NONE, panels: null, revealLeft: () => {}, history: NONE },
    ...{ reading: NONE, printing: NONE, readMode: NONE, darkPages: NONE, fullScreen: NONE },
    ...{ tools: NONE, selection: NONE, restyle: NONE, text: NONE, lines: NONE, properties: NONE },
    ...{
      documentTools: NONE,
      turns: NONE,
      threads: NONE,
      filters: NONE,
      fields: NONE,
      pages: NONE,
    },
    focusPageField: () => {},
    undo: pdfUndo(PdfLiveChanges.load()),
    steps,
  };
  return renderHook(() => usePdfSurfaceActions(slices)).result.current;
}

describe('usePdfSurfaceActions', () => {
  it('says a dimmed Undo’s earlier changes are in version history once the stored file was replaced', () => {
    const actions = actionsWith({ canUndo: false, canRedo: false, replaced: true });
    expect(actions[UNDO]).toMatchObject({ disabled: true, hint: PDF_UNDO_REPLACED_HINT });
    expect(actions[REDO]?.hint).toBeUndefined();
  });

  it('says nothing while Undo has a step, or where no replacement ended any', () => {
    expect(
      actionsWith({ canUndo: true, canRedo: false, replaced: true })[UNDO]?.hint,
    ).toBeUndefined();
    expect(
      actionsWith({ canUndo: false, canRedo: false, replaced: false })[UNDO]?.hint,
    ).toBeUndefined();
  });
});
