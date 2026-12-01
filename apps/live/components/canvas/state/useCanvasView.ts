'use client';

import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useCanvasPinchZoom } from '@/hooks/canvas/useCanvasPinchZoom';
import { useEraserConfig } from '@/hooks/canvas/useEraserConfig';

// This person's own canvas view and tool settings (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's
// state"): pinch to zoom on touch screens and the trackpad (Ctrl+wheel), which only moves this person's view, and the
// eraser's settings (docs/specs/008-canvas/eraser-panel.md), kept in this browser and read by the erase gesture.
export function useCanvasView(core: DocumentCore) {
  const { isPinchingRef } = useCanvasPinchZoom({
    canvasMainRef: core.canvasMainRef,
    viewport: core.viewport,
  });
  const eraserSettings = useEraserConfig();
  return {
    isPinchingRef,
    eraserSettings,
    // The Eraser Panel's reads.
    eraserConfig: eraserSettings.config,
    onChangeEraserField: eraserSettings.setField,
  };
}

export type CanvasView = ReturnType<typeof useCanvasView>;
