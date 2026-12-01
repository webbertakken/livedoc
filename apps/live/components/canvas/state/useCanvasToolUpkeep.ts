'use client';

import type { EditorMode } from '@livedoc/document';
import type { CanvasTool } from '@/components/palette/palette.types';
import { useDesktopOnlyToolExit } from '@/hooks/canvas/useDesktopOnlyToolExit';
import { useFormatTool } from '@/hooks/canvas/useFormatTool';
import { useModeDefaultTool } from '@/hooks/canvas/useModeDefaultTool';

// The canvas tool's upkeep (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): the tool
// itself is the core's (the search panel, the command palette, the tours and the presentation read it on any tab);
// what keeps it right for the canvas lives here. Each effect only sets this person's own tool, so none has work to do
// before a canvas tab shows: the tool a mode starts with (editor-modes.md), Slide Deck put down on a phone
// (presentation-mode.md), and the Format tool's boundary and Done (canvas-and-palette.md).

export type CanvasToolUpkeepInput = {
  editorMode: { mode: EditorMode };
  canvasTool: CanvasTool;
  /** The core's raw tool setter: an automatic switch, never counted as a pick. */
  setCanvasToolUntracked: (tool: CanvasTool) => void;
  setFormatSourceId: (id: string | null) => void;
  /** An embedded viewer always starts on Hand. */
  embedMode: boolean;
};

export function useCanvasToolUpkeep({
  editorMode,
  canvasTool,
  setCanvasToolUntracked,
  setFormatSourceId,
  embedMode,
}: CanvasToolUpkeepInput): { exitFormatTool: () => void } {
  useModeDefaultTool(editorMode.mode, canvasTool, setCanvasToolUntracked, embedMode);
  useDesktopOnlyToolExit(canvasTool, setCanvasToolUntracked);
  return useFormatTool({ canvasTool, setCanvasTool: setCanvasToolUntracked, setFormatSourceId });
}
