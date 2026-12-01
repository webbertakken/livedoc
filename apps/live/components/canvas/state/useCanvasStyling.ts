'use client';

import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { useElementStyle } from '@/hooks/canvas/useElementStyle';
import { useFlowchartSetters } from '@/hooks/canvas/useFlowchartSetters';
import { useStylePreview } from '@/hooks/canvas/useStylePreview';

// Styling on the canvas (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): the selection's
// look and layering (useElementStyle), a mind map's arrange, the flowchart's setters (useFlowchartSetters) and the
// style presets' hover preview (useStylePreview). Each is an act the canvas's menus, toolbars and tiles start.
export function useCanvasStyling(core: DocumentCore) {
  const {
    activeId,
    activeTab,
    checkpointBurst,
    commitActiveTab,
    commitTabs,
    currentSelectionIds,
    editsBlocked,
    previewingRef,
    readSelection,
    rememberingCommit,
    rememberingTickTabs,
    selectionPrimary,
    setEditingId,
    setMultiSelectedIds,
    setSelectedId,
    styleMemory,
    tabsRef,
    tickTabs,
    toast,
  } = core;

  // Element styling / layering actions (lock, layer order, text size /
  // align / style, fill / stroke / text colour, opacity, padding, the
  // arrow + border presets, shape-kind morph, reset-to-theme). All
  // mutate the current selection; see useElementStyle.
  const { mindArrangeActions: styleMindArrange, ...style } = useElementStyle({
    currentSelectionIds,
    selectionPrimary,
    readSelection,
    activeTab,
    activeId,
    editsBlocked,
    // Every style setter the context menu reaches records into style memory.
    commit: rememberingCommit,
    commitActiveTab,
    tickTabs: rememberingTickTabs,
    checkpointBurst,
    notify: (tone, message) => toast[tone](message),
  });

  // A new group is selected with its title open to type (docs/specs/009-elements/mind-node.md "Groups").
  const mindArrangeActions = {
    ...styleMindArrange,
    group: () => {
      const id = styleMindArrange.group();
      if (id) {
        setMultiSelectedIds(new Set());
        setSelectedId(id);
        setEditingId(id);
      }
      return id;
    },
  };

  // The flowchart's step type, direction, lanes and Tidy (docs/specs/009-elements/flowchart.md): one
  // bundle the step toolbar and the Flowchart menu section read from the editor context.
  const flowchartActions = useFlowchartSetters({
    currentSelectionIds,
    commitActiveTab,
    elements: () => activeTab.elements,
    editsBlocked,
    notify: (tone, message) => toast[tone](message),
  });

  // Hover-to-preview for the style-preset tiles (docs/specs/010-palette/style-presets.md): hovering a preset on
  // a desktop pointer shows it live; the change only sticks on click. See
  // useStylePreview — preview/revert go through tickTabs (no history), the
  // commit restores the original first so undo snapshots the true pre-hover
  // state.
  const { clearPreview: clearStylePreview, ...preview } = useStylePreview({
    editsBlocked,
    activeId,
    currentSelectionIds,
    tabsRef,
    tickTabs,
    commitTabs,
    previewingRef,
    onCommitted: styleMemory.recordEdit,
  });

  return { ...style, mindArrangeActions, flowchartActions, clearStylePreview, ...preview };
}

export type CanvasStyling = ReturnType<typeof useCanvasStyling>;
