'use client';

import { useArrowConnect } from '@/app/document/[id]/useArrowConnect';
import { useEditorDrag } from '@/hooks/canvas/useEditorDrag';
import { useElementSelectionActions } from '@/hooks/canvas/useElementSelectionActions';
import { useEntityActions } from '@/hooks/canvas/useEntityActions';
import { planStateFor } from '@/hooks/plan-part/plan-part-store';
import type { BoardActions } from './useBoardActions';
import type { CanvasClipboard } from './useCanvasClipboard';
import type { CoreWithActs } from './canvas-tiers';

// Acting on what is selected on the canvas (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"):
// the drag in all its forms (useEditorDrag), click-to-connect (useArrowConnect), the entity's verbs (useEntityActions)
// and the structural selection actions: delete, duplicate, lock, stacking, marquee (useElementSelectionActions). Each
// is an act a press, a drag, a menu or a key on the canvas starts; the selection itself stays the core's.
export function useCanvasSelection(core: CoreWithActs) {
  const {
    activeId,
    activeTab,
    activeTabLocked,
    alignmentGuidesRef,
    applyFormatFromSource,
    autoRebindArrowsRef,
    cancelToCheckpoint,
    commitElements: commit,
    commitTabs,
    createBlocked,
    currentSelectionIds,
    dropIconElementOnShape,
    editingId,
    editsBlocked,
    elementDeleteGuard,
    esBoard,
    formatSourceId,
    formatToolActive,
    isPinchingRef,
    isReadOnly,
    layerInertIds,
    layerLockedIds,
    lockedByOther,
    markCheckpoint,
    participant,
    readSelection,
    setEditingId,
    setFormatSourceId,
    setMultiSelectedIds,
    setSelectedId,
    styleMemory,
    tick,
    zoomRef,
  } = core;

  // Click-to-connect (docs/specs/008-canvas/canvas-and-palette.md): the armed source, completed on the next element
  // click (the drag routes it) or abandoned. The palette's Arrow and Line arm it (useElementCreation).
  const connect = useArrowConnect({
    editsBlocked: createBlocked,
    activeId,
    activeTab,
    setSelectedId,
    commitTabs,
    styleNewElement: styleMemory.styleNewElement,
  });

  // Structural element operations (delete, marquee commit, lock, and the duplicate family). They change the element
  // set and/or the selection rather than element fields; see useElementSelectionActions.
  const selectionActions = useElementSelectionActions({
    sheetDeleteGuard: elementDeleteGuard,
    currentSelectionIds,
    readSelection,
    activeTab,
    commit,
    setSelectedId,
    setEditingId,
    setMultiSelectedIds,
    setFormatSourceId,
    lockedByOther,
    layerLockedIds,
    layerInertIds,
  });

  // The hook owns the drag state and its `begin*` dispatchers, reading fresh values on every pointer move without
  // re-attaching listeners. The drag in hand is a store (`dragStore`), read only by what shows it (the modifier hint,
  // a reshaped arrow's frame), so a press re-renders no editor.
  const drag = useEditorDrag({
    activeTab,
    layerInertIds,
    zoomRef,
    readSelection,
    setSelectedId,
    setMultiSelectedIds,
    editingId,
    isReadOnly,
    canMove: participant.can.move,
    canResize: participant.can.resize,
    formatSourceId,
    applyFormatFromSource,
    formatToolActive,
    setFormatSourceId,
    connectSourceId: connect.connectSourceId,
    connectArrowTo: connect.connectArrowTo,
    tick,
    commit,
    markCheckpoint,
    cancelToCheckpoint,
    onIconElementDroppedOnShape: editsBlocked ? undefined : dropIconElementOnShape,
    // A Plan card is only on the canvas while the Plan part is in: its drop is the part's, read as it lands.
    onPlanCardDroppedOnBoard: editsBlocked
      ? undefined
      : (card, status, boardId) =>
          (core.documentId ? planStateFor(core.documentId) : null)?.plan.dropPlanCardOnBoard(
            card,
            status,
            boardId,
          ),
    autoRebindArrowsRef,
    styleNewElement: styleMemory.styleNewElement,
    alignmentGuidesRef,
    isPinchingRef,
    // Insert between (docs/specs/021-event-storming/event-storming.md): dragging a note already on the board into a
    // gap, while Alt is held. Same gate the palette drag uses, so both entry points agree about when the gesture is
    // available.
    insertGate: {
      esBoard,
      readOnly: isReadOnly,
      tabLocked: activeTabLocked,
      createBlocked,
    },
  });

  // The entity's verbs (docs/specs/009-elements/entity.md): fields saved from the canvas, relationships drawn
  // from a field, the ring's Add Field and Add Related Entity, and the Cardinality presets.
  const entityActions = useEntityActions({
    activeTab,
    readSelection,
    commit,
    styleNewElement: styleMemory.styleNewElement,
    setSelectedId,
    setEditingId,
    beginAnchorDrag: drag.beginAnchorDrag,
    editsBlocked,
  });

  return { ...connect, ...selectionActions, ...drag, entityActions };
}

export type CanvasSelection = ReturnType<typeof useCanvasSelection>;
/** The core with the canvas's selection acts and clipboard: what the canvas's drawing reads. */
export type SelectionEditor = CoreWithActs & CanvasSelection & CanvasClipboard & BoardActions;
