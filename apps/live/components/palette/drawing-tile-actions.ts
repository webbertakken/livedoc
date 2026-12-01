// The palette's tile-handler bundle (PaletteTileActions), built from the canvas's drawing (useCanvasDrawing), for a
// surface outside the palette that places tiles: the search panel's non-shape "Add to canvas" results, run by the
// canvas state (useCanvasSearch; docs/specs/008-canvas/canvas-and-palette.md "Search panel").
// Running a tile through the SAME handler the palette grid calls
// (tileHandler) is what keeps a search add identical to clicking the tile.
// No mobile-close / draw-armed wrapping: that is the palette's own chrome.

import type { CanvasDrawing } from '@/components/canvas/state/useCanvasDrawing';
import type { PaletteTileActions } from './PaletteTileGrid';

export function drawingTileActions(drawing: CanvasDrawing): PaletteTileActions {
  const {
    addShape,
    addIcon,
    addSticker,
    addTechIcon,
    addText,
    addArrow,
    beginFreehand,
    beginHighlighter,
    beginMarker,
    beginShapePen,
    beginPolygon,
    beginPath,
    addSticky,
    addTable,
    addImage,
    addAnnotation,
    addLinkCard,
    addVideo,
    addAvatar,
    addBanner,
    addHero,
    addHeader,
    addCallout,
    addStatRow,
    addProcess,
    addFlowchart,
  } = drawing;
  const byComponent = {
    avatar: addAvatar,
    banner: addBanner,
    hero: addHero,
    header: addHeader,
    callout: addCallout,
    stat: addStatRow,
    process: addProcess,
    flowchart: addFlowchart,
  } as const;
  return {
    addShape,
    addText,
    beginFreehand,
    beginHighlighter,
    beginMarker,
    beginShapePen,
    beginPolygon,
    beginPath,
    addArrow,
    addSticky,
    addTable,
    addImage: () => addImage?.(),
    addAnnotation,
    addLinkCard,
    addVideo,
    addSticker,
    addComponent: (kind) => byComponent[kind](),
    addIcon,
    addTechIcon,
    hasImage: !!addImage,
  };
}
