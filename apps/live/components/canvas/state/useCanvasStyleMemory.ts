'use client';

import type { Element, Tab } from '@livedoc/document';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useStyleMemory } from '@/hooks/canvas/useStyleMemory';

// Style memory on the canvas (docs/specs/008-canvas/quick-style-panel.md;
// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): what the panel or the context menu last
// chose per element kind, kept in this person's own browser and applied to the next element they draw. Only styling
// records into it and only drawing reads it, so it lives with them; it loads at the first canvas tab shown and writes
// what is pending when the canvas state unmounts. The style setters get `commit` / `tickTabs` wrapped to record into
// it.
export function useCanvasStyleMemory(core: DocumentCore) {
  const {
    activeId,
    activeTheme,
    commitElements: commit,
    documentId,
    drawMode,
    editsBlocked,
    liveActiveElements,
    tabsRef,
    tickTabs,
  } = core;
  const styleMemory = useStyleMemory({ documentId, theme: activeTheme, board: drawMode });
  const rememberingCommit = (mapElements: (els: Element[]) => Element[]) => {
    const before = liveActiveElements();
    commit(mapElements);
    if (!editsBlocked) styleMemory.recordEdit(before, mapElements(before));
  };
  const rememberingTickTabs = (mapTabs: (ts: Tab[]) => Tab[]) => {
    const beforeTabs = tabsRef.current;
    tickTabs(mapTabs);
    const before = beforeTabs.find((t) => t.id === activeId)?.elements;
    const after = mapTabs(beforeTabs).find((t) => t.id === activeId)?.elements;
    if (before && after && !editsBlocked) styleMemory.recordEdit(before, after);
  };
  return {
    styleMemory,
    styleNewElement: styleMemory.styleNewElement,
    rememberingCommit,
    rememberingTickTabs,
  };
}

export type CanvasStyleMemory = ReturnType<typeof useCanvasStyleMemory>;
