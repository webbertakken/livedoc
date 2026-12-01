'use client';

import { useCallback } from 'react';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useLoneRootLanding } from '@/app/document/[id]/useLoneRootLanding';
import { useKeyboardAvoidance } from '@/hooks/canvas/useKeyboardAvoidance';
import { usePruneInertSelection } from '@/hooks/canvas/usePruneInertSelection';
import { useFocusNewPlanElement } from '@/hooks/plan/useFocusNewPlanElement';

// The canvas's own upkeep of its view and selection (docs/specs/006-document/kinds-outside-the-canvas.md "The
// editor's state"): local to this person, nothing written or sent, so none of it has work to do before a canvas tab
// shows.
export function useCanvasUpkeep(core: DocumentCore): void {
  const {
    activeId,
    activeTab,
    canvasMainRef,
    focusBounds,
    hydrated,
    layerInertIds,
    loadedTabIds,
    participant,
    readSelection,
    selectionStore,
    setSelectedId,
    setViewportOffset,
    sheetChartIds,
    zoomRef,
  } = core;

  // A phone's keyboard never hides the caret on the canvas (useKeyboardAvoidance).
  useKeyboardAvoidance({ canvasMainRef, zoomRef, setViewportOffset });
  // A brainstorm about to start lands with its central idea selected (mind-node.md "A lone root opens selected").
  useLoneRootLanding({
    hydrated,
    activeId,
    tabLoaded: loadedTabIds.has(activeId),
    elements: activeTab.elements,
    mayWrite: participant.can.writeText,
    select: setSelectedId,
  });
  // A layer turning hidden or locked drops its elements from the live selection (layers.md).
  // A chart its Sheet draws stays selected while its element menu acts on it (sheet.md "Charts").
  usePruneInertSelection(layerInertIds, selectionStore, sheetChartIds);
  // A board, visualisation or Sheet this person just added glides into view, as Focus does.
  const selectedNow = useCallback(() => readSelection().selectedId, [readSelection]);
  useFocusNewPlanElement({
    tabId: activeId,
    elements: activeTab.elements,
    selectedId: selectedNow,
    focus: focusBounds,
  });
}
