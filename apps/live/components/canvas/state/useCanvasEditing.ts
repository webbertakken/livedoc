'use client';

import { surfaceOf } from '@livedoc/document';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useSelectionEditing } from '@/app/document/[id]/useSelectionEditing';
import { useCanvasA11y } from '@/hooks/canvas/useCanvasA11y';
import { usePortalSetters } from '@/hooks/canvas/usePortalSetters';

// Editing on the canvas (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): a label's edit,
// type-to-edit, click and shift-click select (useSelectionEditing), the portal and session setters of the element's menu
// (usePortalSetters), and the canvas's accessibility upkeep (useCanvasA11y: Tab between elements while the canvas has
// the focus, and the selection announced). The acts run when the canvas calls them; the upkeep listens only while a
// canvas tab shows and only moves this person's own selection.
export function useCanvasEditing(core: DocumentCore) {
  const {
    activeId,
    activeTab,
    activeTabLocked,
    adoptLayerNameFromLabel,
    applyFormatFromSource,
    cancelToCheckpoint,
    canGrowMindNode,
    commitElements: commit,
    commitTabs,
    contextMenu,
    currentSelectionIds,
    documentName,
    documentWorkbook,
    drawMode,
    editingId,
    facilitator,
    formatSourceId,
    formatToolActive,
    isReadOnly,
    keyboardEnabled,
    layerInertIds,
    lockedByOther,
    participant,
    readSelection,
    scrollIntoView,
    selectionStore,
    setContextMenu,
    setDocumentName,
    setEditCursorAtEnd,
    setEditingId,
    setFormatSourceId,
    setMultiSelectedIds,
    setSelectedId,
    tabs,
    tickTabs,
  } = core;
  const canvasShown = surfaceOf(activeTab, documentWorkbook !== null) === null;

  // Portal links (docs/specs/009-elements/portal-element.md): a link can point at a portal on ANOTHER tab, so these
  // setters need the whole tab list and a tabs-wide commit rather than the active tab's element mapper.
  const portalSetters = usePortalSetters({
    currentSelectionIds,
    contextTargetId: contextMenu?.mode === 'element' ? contextMenu.elementId : null,
    commitTabs,
    tabs,
    activeId,
    setSelectedId,
    sessionToolsBlocked: facilitator.sessionToolsBlocked,
  });

  // Selection-editing handlers (label edit, type-to-edit, single and shift-click select). See useSelectionEditing.
  const editing = useSelectionEditing({
    readSelection,
    isReadOnly,
    tabLocked: activeTabLocked,
    canWriteText: participant.can.writeText,
    layerInertIds,
    adoptLayerName: adoptLayerNameFromLabel,
    formatSourceId,
    formatToolActive,
    documentName,
    tabs,
    activeTab,
    drawMode,
    editingId,
    commit,
    discardLastStep: cancelToCheckpoint,
    tickTabs,
    applyFormatFromSource,
    lockedByOther,
    set: {
      setFormatSourceId,
      setSelectedId,
      setEditingId,
      setEditCursorAtEnd,
      setMultiSelectedIds,
      setDocumentName,
      setContextMenu,
    },
  });

  // Canvas accessibility baseline (docs/specs/004-interface-design/canvas-accessibility.md): Tab / Shift+Tab element
  // traversal while the canvas surface is focused, plus screen-reader live-region announcements on selection changes.
  useCanvasA11y({
    enabled: keyboardEnabled && canvasShown,
    elements: activeTab.elements,
    selection: selectionStore,
    editingId,
    selectElement: editing.selectElement,
    lockedByOther,
    layerInertIds,
    scrollIntoView,
    ownsTabKey: canGrowMindNode,
  });

  return { ...portalSetters, ...editing };
}

export type CanvasEditing = ReturnType<typeof useCanvasEditing>;
/** The core with the canvas's editing: what the canvas state's other parts read. */
export type EditingEditor = DocumentCore & CanvasEditing;
