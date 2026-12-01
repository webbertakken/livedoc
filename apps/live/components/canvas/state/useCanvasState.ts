import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useBoardActions } from './useBoardActions';
import { useCanvasClipboard } from './useCanvasClipboard';
import { useCanvasCollab } from './useCanvasCollab';
import { useCanvasEditing } from './useCanvasEditing';
import { useCanvasElements } from './useCanvasElements';
import { useCanvasGrowth } from './useCanvasGrowth';
import { useCanvasDrawing } from './useCanvasDrawing';
import { useCanvasEdits } from './useCanvasEdits';
import { useCanvasKeys } from './useCanvasKeys';
import { useCanvasPhotoImport } from './useCanvasPhotoImport';
import { useCanvasSearch } from './useCanvasSearch';
import { useCanvasSelection } from './useCanvasSelection';
import { useCanvasStyleMemory } from './useCanvasStyleMemory';
import { useCanvasStyling } from './useCanvasStyling';
import { useCanvasToolUpkeep } from './useCanvasToolUpkeep';
import { useCanvasLaser } from './useCanvasLaser';
import { useCanvasUpkeep } from './useCanvasUpkeep';
import { useCanvasView } from './useCanvasView';

// The canvas's state (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): what only a canvas
// reads, mounted with the canvas's code at the first canvas tab shown and fed by the document core. Nothing here writes
// the document or sends to the room on its own: each act runs when the canvas calls it, and each effect keeps this
// person's own view. The canvas's fields leave the document core for it slice by slice (plans/0027).
export function useCanvasState(core: DocumentCore) {
  useCanvasUpkeep(core);
  // The tool's upkeep before drawing's: a mode's tool is set before the dock picks up its pen on entering Draw mode.
  const tool = useCanvasToolUpkeep(core);
  // The tiers (canvas-tiers.ts). First what the canvas keeps beside the core: style memory, which styling records into
  // and drawing reads, and Add from Photo's entry points, which the clipboard and search read, and growth, which editing and the keys read. Then what reads only
  // that: editing (the clipboard pastes text into a label through its type-to-edit), styling, the elements' acts and
  // the view (the drag reads the pinch). Then the selection's acts, the clipboard and the board's acts, then drawing
  // (the Arrow arms the connect), then the keys, search and the canvas's edits, which read all of it with the core.
  const memory = useCanvasStyleMemory(core);
  const photo = useCanvasPhotoImport(core);
  const growth = useCanvasGrowth(core);
  const canvasCore = { ...core, ...memory, ...photo, ...growth };
  const editing = useCanvasEditing(canvasCore);
  const styling = useCanvasStyling(canvasCore);
  const elements = useCanvasElements(canvasCore);
  const view = useCanvasView(canvasCore);
  const withActs = { ...canvasCore, ...editing, ...styling, ...elements, ...view };
  const selection = useCanvasSelection(withActs);
  const clipboard = useCanvasClipboard(withActs);
  const boards = useBoardActions(withActs);
  const withSelection = { ...withActs, ...selection, ...clipboard, ...boards };
  const drawing = useCanvasDrawing(withSelection);
  const withDrawing = { ...withSelection, ...drawing };
  useCanvasKeys(withDrawing);
  useCanvasSearch(withDrawing);
  const collab = useCanvasCollab(core);
  const edits = useCanvasEdits(withDrawing);
  const laser = useCanvasLaser(core);
  return {
    ...memory,
    ...photo,
    ...growth,
    ...editing,
    ...styling,
    ...elements,
    ...view,
    ...selection,
    ...clipboard,
    ...drawing,
    ...tool,
    ...collab,
    ...boards,
    ...edits,
    ...laser,
  };
}

export type CanvasState = ReturnType<typeof useCanvasState>;
