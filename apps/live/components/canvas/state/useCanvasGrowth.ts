'use client';

import { useEffect } from 'react';
import { settleFlowcharts } from '@livedoc/document';
import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { routeGrowth } from '@/hooks/canvas/growth-routing';
import { useFlowchartGrowth } from '@/hooks/canvas/useFlowchartGrowth';
import { useMindGrowth } from '@/hooks/canvas/useMindGrowth';
import { useMindOutline } from '@/hooks/canvas/useMindOutline';
import { registerChartSettle } from '@/hooks/editor/chart-settle-registry';
import { contentAddBlocked } from '@/lib/editor-capabilities';

// Growth (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state", Growth): a mind map's or a
// flowchart's next element grown by Tab, Enter or the "+" ring (docs/specs/009-elements/mind-node.md,
// docs/specs/009-elements/flowchart.md), routed through one API (growth-routing.ts) so the keys and the label editor
// serve both; Add Parent; Edit Outline. And the settle that lays a chart out again when a commit changes its
// structure, registered with the core's commit while mounted: with the auto layout they share, all of it loads with
// the canvas's code.
export function useCanvasGrowth(core: DocumentCore) {
  const {
    activeId,
    activeTab,
    commitTabs,
    createBlocked,
    participant,
    scrollIntoView,
    setEditingId,
    setSelectedId,
    structureCreateBlocked,
  } = core;

  useEffect(() => registerChartSettle(settleFlowcharts), []);

  const growthOpts = {
    // A Participant grows a mind map or a flowchart (docs/specs/013-workspace/share-roles.md): branches and steps
    // are content.
    editsBlocked: contentAddBlocked({
      participating: participant.participating,
      canAddContent: participant.can.addContent,
      blocked: createBlocked,
      structureBlocked: structureCreateBlocked,
    }),
    participating: participant.participating,
    activeId,
    activeTab,
    commitTabs,
    setSelectedId,
    setEditingId,
    scrollIntoView,
  };
  const flowchartGrowth = useFlowchartGrowth(growthOpts);
  const mindGrowth = useMindGrowth(growthOpts);
  const { addMindParent } = mindGrowth;
  const { canGrowMindNode, growMindNode, abandonMindNode, escapeGrownMindNode } = routeGrowth(
    mindGrowth,
    flowchartGrowth,
  );
  // Edit Outline (docs/specs/009-elements/mind-node.md "Edit Outline").
  const mindOutline = useMindOutline({
    editsBlocked: structureCreateBlocked,
    activeId,
    activeTab,
    commitTabs,
  });
  return {
    canGrowMindNode,
    growMindNode,
    addMindParent,
    abandonMindNode,
    escapeGrownMindNode,
    mindOutline,
  };
}

export type CanvasGrowth = ReturnType<typeof useCanvasGrowth>;
