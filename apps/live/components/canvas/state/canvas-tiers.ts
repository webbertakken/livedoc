import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import type { CanvasEditing } from './useCanvasEditing';
import type { CanvasGrowth } from './useCanvasGrowth';
import type { CanvasPhotoImport } from './useCanvasPhotoImport';
import type { CanvasStyleMemory } from './useCanvasStyleMemory';
import type { CanvasElements } from './useCanvasElements';
import type { CanvasStyling } from './useCanvasStyling';
import type { CanvasView } from './useCanvasView';

// The canvas state is built in tiers (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): the
// parts that read only the core come first, and the parts after them read the core with those acts.

/** The core with what the canvas keeps beside it: style memory, Add from Photo's entry points and growth. */
export type CanvasCore = DocumentCore & CanvasStyleMemory & CanvasPhotoImport & CanvasGrowth;

/** The core with the canvas's first tier: editing, styling, the elements' acts and the canvas's view. */
export type CoreWithActs = CanvasCore & CanvasEditing & CanvasStyling & CanvasElements & CanvasView;
