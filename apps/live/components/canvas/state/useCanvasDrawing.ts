'use client';

import { useEffect } from 'react';
import { useElementCreation } from '@/app/document/[id]/useElementCreation';
import { useInkToText } from '@/hooks/canvas/useInkToText';
import { useShapeDrawing } from '@/hooks/canvas/useShapeDrawing';
import { useSnapColours } from '@/hooks/canvas/useSnapColours';
import { useWhiteboard } from '@/hooks/canvas/useWhiteboard';
import { useLatest } from '@/hooks/ui/useLatest';
import { isPathEditing } from '@/lib/path-edit';
import { writeUserPreferences } from '@/lib/user-preferences';
import type { SelectionEditor } from './useCanvasSelection';

// Drawing on the canvas (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): the armed draw and
// its commits (useShapeDrawing), the palette's adds (useElementCreation), the whiteboard dock with its pens and Snap
// Colours (useWhiteboard), and Convert to Text (useInkToText). Each is an act a tool, the palette, the dock or a press
// on the canvas starts; the one upkeep, the dock's pen picked up on entering Draw mode, only arms this person's own
// draw. Choosing a template puts an armed draw down through what this registers with the core.
export function useCanvasDrawing(core: SelectionEditor) {
  const {
    activeId,
    activeTab,
    addBoxed,
    addBoxedAt,
    aiCapable,
    aiProviders,
    armConnect,
    canvasTool,
    commitElements: commit,
    commitTabs,
    createBlocked,
    currentSelectionIds,
    drawMode,
    editingId,
    embedMode,
    isReadOnly,
    layerInertIds,
    layerLockedIds,
    participant,
    placePaletteCard,
    planSpreadsheets,
    readSelection,
    registerDrawCancel,
    selectCanvasTool,
    selfParticipant,
    setCanvasToolUntracked: setCanvasTool,
    setEditingId,
    setMultiSelectedIds,
    setSelectedId,
    setUserPreferences,
    structureBlocked,
    structureCreateBlocked,
    styleMemory,
    toast,
    userPreferences,
    zoomRef,
  } = core;

  // Convert to Text (docs/specs/023-draw-mode/ink-to-text.md): selected pen strokes read into a text element.
  const inkToText = useInkToText({
    activeTab,
    selectionIds: currentSelectionIds,
    layerLockedIds,
    commit,
    readOnly: isReadOnly,
    createBlocked,
    aiEnabled: aiCapable,
    provider: aiProviders.reader,
    ownerId: selfParticipant.id,
    toast,
    selectOnly: (id) => {
      setMultiSelectedIds(new Set());
      setSelectedId(id);
    },
  });

  // Draw-to-size and the pens (the pendingDraw state machine and its commits). The palette's adds below arm it.
  const drawing = useShapeDrawing({
    editsBlocked: createBlocked,
    readSelection,
    canvasTool,
    setCanvasTool,
    activeTab,
    drawMode,
    commit,
    setSelectedId,
    setMultiSelectedIds,
    setEditingId,
    zoomRef,
    styleNewElement: styleMemory.styleNewElement,
    onPlanCardPlace: placePaletteCard,
    joinsContexts: participant.can.contexts,
  });
  const { pendingDraw, beginDraw, cancelDrawShape } = drawing;

  // Choosing a template puts the armed draw down with the tool (useTemplateFlow, the core's).
  const cancelDraw = useLatest(cancelDrawShape);
  useEffect(() => registerDrawCancel(() => cancelDraw.current()), [registerDrawCancel, cancelDraw]);

  // The palette's adds. See useElementCreation.
  const creation = useElementCreation({
    editsBlocked: createBlocked,
    imagesBlocked: embedMode,
    activeId,
    activeTab,
    readSelection,
    commitTabs,
    setSelectedId,
    setEditingId,
    addBoxed,
    addBoxedAt,
    beginDraw,
    armConnect,
    styleNewElement: styleMemory.styleNewElement,
    onPlanCardPlace: placePaletteCard,
    onPlanSheetPlace: (start) => planSpreadsheets.make({ start }),
  });

  // Snap colours (docs/specs/023-draw-mode/draw-mode.md "Snap colours"): one commit, one undo step.
  const snapColours = useSnapColours({
    elements: activeTab.elements,
    inertIds: layerInertIds,
    editsBlocked: structureBlocked,
    commit,
  });

  // The whiteboard dock (docs/specs/023-draw-mode/draw-mode.md): device-local pens, recognition and
  // eraser mode, and the dock presses turned into ordinary editor calls.
  const whiteboardDock = useWhiteboard({
    activeTab,
    drawMode,
    canvasTool,
    pendingDraw,
    editsBlocked: structureCreateBlocked,
    setCanvasTool,
    selectCanvasTool,
    beginDraw,
    cancelDraw: cancelDrawShape,
    pathEditing: isPathEditing(activeTab.elements, editingId),
    leavePathEdit: () => setEditingId(null),
    snapColours,
    userPreferences,
    setUserPreferences,
    writeUserPreferences,
    ownerId: selfParticipant.id,
  });

  return {
    ...drawing,
    ...creation,
    canConvertToText: inkToText.canConvertToText,
    convertToText: inkToText.convertToText,
    whiteboardDock,
  };
}

export type CanvasDrawing = ReturnType<typeof useCanvasDrawing>;
/** The core with the canvas's selection acts and drawing: what the canvas state's other parts read. */
export type DrawingEditor = SelectionEditor & CanvasDrawing;
