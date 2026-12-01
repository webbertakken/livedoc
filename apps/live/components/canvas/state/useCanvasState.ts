import type { DocumentCore } from '@/app/document/[id]/EditorContext';

// The canvas's state (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): what only a canvas
// reads, mounted with the canvas's code and fed by the document core. It holds nothing yet; the canvas's fields leave
// the document core for it slice by slice (plans/0027).
export type CanvasState = Readonly<Record<never, never>>;

const NOTHING_YET: CanvasState = Object.freeze({});

export function useCanvasState(_core: DocumentCore): CanvasState {
  return NOTHING_YET;
}
