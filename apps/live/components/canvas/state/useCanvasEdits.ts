'use client';

import { DEFAULT_SCHEME_ID } from '@livedoc/document';
import { useCanvasEraser } from '@/hooks/canvas/useCanvasEraser';
import { useLibraryShapeInsert } from '@/hooks/canvas/useLibraryShapeInsert';
import { usePathCommits } from '@/hooks/canvas/usePathCommits';
import type { QuickStyleDeps } from '@/hooks/canvas/useQuickStyle';
import { useSwatchOverrides } from '@/hooks/canvas/useSwatchOverrides';
import { useTagColourSetter } from '@/hooks/editor/useTagColourSetter';
import { usePlanTabActions } from '@/hooks/plan/usePlanTabActions';
import { useSheetCsvDrop } from '@/hooks/sheets/useSheetCsvDrop';
import { isPdfFile } from '@/lib/pdf-document/open-pdf-as-document';
import { writeUserPreferences } from '@/lib/user-preferences';
import type { DrawingEditor } from './useCanvasDrawing';

// The canvas's edits that its own tools, palette and panels call (docs/specs/008-canvas/): a tag's colour, the Path
// tool, the eraser, Quick Style, a file dropped, a library shape placed, a Board or Dashboard tab started. Each runs
// only when called from the canvas, so none has anything to do before a canvas tab shows.
export function useCanvasEdits(core: DrawingEditor) {
  const {
    activeId,
    activeTab,
    activeTheme,
    addArrivedPdf,
    canEdit,
    clipboardFileDrop: dropBoardFile,
    commitElements: commit,
    commitTabs,
    drawMode,
    editorMode,
    eraserSettings,
    getViewportCenter,
    highlighter,
    layerInertIds,
    liveActiveElements,
    markCheckpoint,
    markTabLoaded,
    participant,
    pendingDraw,
    planSpreadsheets,
    bringCardTypes,
    selfParticipant,
    setEditingId,
    setMultiSelectedIds,
    setSelectedId,
    setUserPreferences,
    structureBlocked,
    structureCreateBlocked,
    styleMemory,
    tick,
    tickTabs,
    userPreferences,
    whiteboardDock,
  } = core;

  // A card tag's colour for the tab (docs/specs/009-elements/tag-colours.md).
  const setTagColour = useTagColourSetter({ activeTab, canEdit, commitTabs });
  // Board and Dashboard tabs (docs/specs/026-plan/plan-tabs.md).
  const planTabs = usePlanTabActions({
    activeId,
    commitTabs,
    tickTabs,
    bringCardTypes,
    markTabLoaded,
    newSpreadsheet: planSpreadsheets.make,
  });
  // The Path tool (docs/specs/023-draw-mode/path-tool.md): a drawn path, a continued one, an edit.
  const { commitPath, commitPathEdit } = usePathCommits({
    editsBlocked: structureCreateBlocked,
    commit,
    elements: () => activeTab.elements,
    styleNewElement: styleMemory.styleNewElement,
    setSelectedId,
  });
  // Eraser canvas tool (docs/specs/008-canvas/canvas-and-palette.md): press / drag to delete any element the
  // pointer touches, as a single-undo gesture. Canvas calls beginErase
  // from its capture-phase pointerdown. See useCanvasEraser.
  const { beginErase } = useCanvasEraser({
    config: eraserSettings.config,
    whiteboard: whiteboardDock.whiteboard ? { mode: whiteboardDock.prefs.eraserMode } : null,
    editsBlocked: structureBlocked,
    layerInertIds,
    activeId,
    activeTab,
    tick,
    markCheckpoint,
    setSelectedId,
    setEditingId,
  });
  // The quick style panel (docs/specs/008-canvas/quick-style-panel.md): its view of the selection and one
  // action per choice. The panel itself decides where and whether it shows.
  const swatchOverrides = useSwatchOverrides({
    themeId: activeTab.theme ?? DEFAULT_SCHEME_ID,
    userPreferences,
    setUserPreferences,
    writeUserPreferences,
    ownerId: selfParticipant.id,
  });
  // Every input of the Quick Style view but the selection, which QuickStyleHost reads from the store.
  const quickStyleDeps: QuickStyleDeps = {
    activeTab,
    drawMode,
    theme: activeTheme,
    editsBlocked: structureBlocked,
    canStyle: participant.participating ? participant.can.recolour : undefined,
    liveElements: liveActiveElements,
    commit,
    memory: styleMemory,
    swatchOverrides,
    pen: {
      held: whiteboardDock.tool === 'pen' ? whiteboardDock.activePen : null,
      update: whiteboardDock.updatePen,
    },
    highlighter,
    toolIntent: pendingDraw,
  };
  // A CSV file dropped in Plan makes a spreadsheet of it (docs/specs/029-sheets/plan-links.md "Starts and tours"); a
  // PDF joins the document as a PDF tab (docs/specs/035-pdf-documents/files-print-and-sync.md "On an open canvas
  // document").
  const dropFileOnCanvas = useSheetCsvDrop({
    planMode: editorMode.mode === 'plan',
    blocked: structureCreateBlocked,
    makeSpreadsheet: (file) => planSpreadsheets.make({ file }),
    dropOther: (file, at) =>
      isPdfFile(file) ? addArrivedPdf(file, 'drop') : dropBoardFile(file, at),
  });
  // Shapes placed from the palette's My shapes (docs/specs/013-workspace/shape-libraries.md): like a
  // paste, one commit, selected.
  const insertLibraryShape = useLibraryShapeInsert({
    activeTab,
    editsBlocked: structureBlocked,
    commit,
    setSelectedId,
    setMultiSelectedIds,
    getViewportCenter,
  });

  return {
    planTabs,
    setTagColour,
    dropBoardFile: dropFileOnCanvas,
    insertLibraryShape,
    quickStyleDeps,
    beginErase,
    commitPath,
    commitPathEdit,
  };
}
