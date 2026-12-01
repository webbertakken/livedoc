import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useBoardActions } from './useBoardActions';
import { useCanvasCollab } from './useCanvasCollab';
import { useCanvasEdits } from './useCanvasEdits';
import { useCanvasKeys } from './useCanvasKeys';
import { useCanvasSearch } from './useCanvasSearch';
import { useCanvasToolUpkeep } from './useCanvasToolUpkeep';
import { useCanvasLaser } from './useCanvasLaser';
import { useCanvasUpkeep } from './useCanvasUpkeep';

// The canvas's state (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): what only a canvas
// reads, mounted with the canvas's code at the first canvas tab shown and fed by the document core. Nothing here writes
// the document or sends to the room on its own: each act runs when the canvas calls it, and each effect keeps this
// person's own view. The canvas's fields leave the document core for it slice by slice (plans/0027).
export function useCanvasState(core: DocumentCore) {
  useCanvasUpkeep(core);
  useCanvasKeys(core);
  useCanvasSearch(core);
  const tool = useCanvasToolUpkeep(core);
  const collab = useCanvasCollab(core);
  const boards = useBoardActions(core);
  const edits = useCanvasEdits(core);
  const laser = useCanvasLaser(core);
  return { ...tool, ...collab, ...boards, ...edits, ...laser };
}

export type CanvasState = ReturnType<typeof useCanvasState>;
