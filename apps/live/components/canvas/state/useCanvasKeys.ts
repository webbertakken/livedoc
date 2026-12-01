'use client';

import { surfaceOf } from '@livedoc/document';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useCanvasKeyboardShortcuts } from '@/hooks/canvas/useCanvasKeyboardShortcuts';
import { useNudgeSelection } from '@/hooks/canvas/useNudgeSelection';
import { isCanvasCovered } from '@/hooks/plan/plan-cover-store';
import { selectAllIds } from '@/lib/select-all-ids';

// The canvas's keys (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"; the keymap in
// docs/specs/008-canvas/canvas-and-palette.md "Keyboard shortcuts"): they listen only while a canvas tab shows, so on
// a surface tab no canvas key acts, and while they listen they take the document's keys too, in the canvas's order.
export function useCanvasKeys(core: DocumentCore): void {
  const {
    activeTab,
    documentWorkbook,
    readSelection,
    layerInertIds,
    setSelectedId,
    setMultiSelectedIds,
    copySelection,
    deleteSelected,
    deleteMultiSelected,
    duplicateSelected,
    duplicateMultiSelected,
    toggleLockSelected,
    toggleLockMultiSelected,
    setViewportZoom,
    whiteboardDock,
  } = core;
  const canvasShown = surfaceOf(activeTab, documentWorkbook !== null) === null;
  // Keyboard nudge (docs/specs/008-canvas/canvas-and-palette.md Move): a run of presses is one undo step.
  const nudgeSelection = useNudgeSelection({
    isReadOnly: core.isReadOnly,
    readSelection,
    activeTab,
    laneBoard: core.esBoard,
    markCheckpoint: core.markCheckpoint,
    tick: core.tick,
    autoRebindArrowsRef: core.autoRebindArrowsRef,
  });

  useCanvasKeyboardShortcuts({
    canvasCovered: isCanvasCovered,
    formatSourceId: core.formatSourceId,
    setFormatSourceId: core.setFormatSourceId,
    readSelection,
    editingId: core.editingId,
    isReadOnly: core.isReadOnly,
    participant: core.participant.participating,
    deleteSelected,
    deleteMultiSelected,
    undo: core.undo,
    redo: core.redo,
    copySelection,
    setCanvasTool: core.setCanvasTool,
    canvasTool: core.canvasTool,
    addShape: core.addShape,
    addText: core.addText,
    addSticky: core.addSticky,
    addArrow: core.addArrow,
    onAddImage: core.addImage ?? null,
    onBeginFreehand: core.beginFreehand,
    canGrowMindNode: core.canGrowMindNode,
    onGrowMindNode: core.growMindNode,
    onEscapeMindNode: core.escapeGrownMindNode,
    onBeginShapePen: core.beginShapePen,
    onBeginEditSelected: core.beginEdit,
    onNudgeSelection: nudgeSelection,
    onTypeIntoSelected: core.typeIntoSelected,
    pendingDraw: core.pendingDraw,
    onCancelDraw: core.cancelDrawShape,
    onToggleLock: () => {
      if (readSelection().multiSelectedIds.size > 0) toggleLockMultiSelected();
      else toggleLockSelected();
    },
    onSelectAll: () => {
      // Hidden / locked layers are left out.
      const allIds = selectAllIds(activeTab, layerInertIds);
      if (allIds.size === 0) return;
      setSelectedId(null);
      setMultiSelectedIds(allIds);
    },
    onDuplicate: () => {
      if (readSelection().multiSelectedIds.size > 0) duplicateMultiSelected();
      else duplicateSelected();
    },
    onCut: () => {
      // Copy to the in-app clipboard, then delete: the two halves the editor already exposes, composed into one
      // undo-friendly action.
      copySelection({ cut: true });
      if (readSelection().multiSelectedIds.size > 0) deleteMultiSelected({ cut: true });
      else deleteSelected({ cut: true });
    },
    onBringToFront: core.bringSelectedToFront,
    onSendToBack: core.sendSelectedToBack,
    onFitToScreen: core.fitToScreen,
    onCycleEditorMode: core.cycleEditorMode,
    onFlipSelection: core.flipSelected,
    onDeselect: core.deselect,
    onZoomIn: () => setViewportZoom((z) => Math.min(5, Math.round((z + 0.1) * 10) / 10)),
    onZoomOut: () => setViewportZoom((z) => Math.max(0.1, Math.round((z - 0.1) * 10) / 10)),
    onZoomReset: () => setViewportZoom(1),
    zenMode: core.zenMode,
    onToggleZen: core.toggleZenMode,
    onOpenSearch: core.openSearch,
    onShortcutUsed: core.onShortcutUsed,
    enabled: core.keyboardEnabled && canvasShown,
    // A whiteboard's keys are its dock's (docs/specs/023-draw-mode/draw-mode.md "Keyboard shortcuts").
    whiteboard: whiteboardDock.whiteboard
      ? {
          pickSelect: whiteboardDock.pickSelect,
          pickPen: whiteboardDock.pickPen,
          pickEraser: whiteboardDock.pickEraser,
          pickSticky: whiteboardDock.pickSticky,
          pickText: whiteboardDock.pickText,
          pickShape: whiteboardDock.pickShape,
          pickPath: whiteboardDock.pickPath,
          openShapes: whiteboardDock.openShapes,
        }
      : null,
  });
}
