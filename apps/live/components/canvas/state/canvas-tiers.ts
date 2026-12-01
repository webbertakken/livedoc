import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import type { CanvasEditing } from './useCanvasEditing';
import type { CanvasElements } from './useCanvasElements';
import type { CanvasStyling } from './useCanvasStyling';
import type { CanvasView } from './useCanvasView';

// The canvas state is built in tiers (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): the
// parts that read only the core come first, and the parts after them read the core with those acts.

/** The core with the canvas's first tier: editing, styling, the elements' acts and the canvas's view. */
export type CoreWithActs = DocumentCore &
  CanvasEditing &
  CanvasStyling &
  CanvasElements &
  CanvasView;
