'use client';

// "Undo" (docs/specs/035-pdf-documents/live-editing-and-storage.md "Undo"): whether the person has a step to take
// back and one to make again, followed as their steps change; none while no file is open.
import { useSyncExternalStore } from 'react';
import type { PdfUndo, PdfUndoState } from './pdf-undo';

const NO_STEPS: PdfUndoState = { canUndo: false, canRedo: false, replaced: false };
const neverChanges = () => () => {};

export function usePdfUndoSteps(undo: Pick<PdfUndo, 'subscribe' | 'get'> | null): PdfUndoState {
  return useSyncExternalStore(
    undo?.subscribe ?? neverChanges,
    () => undo?.get() ?? NO_STEPS,
    () => NO_STEPS,
  );
}
