// A replace scoped to one layer (docs/specs/024-agents/agent-changesets.md "What a changeset is"): the elements of the
// topmost layer of that name are replaced, every other element is left exactly as it is, and a tab with no layer of
// that name gets one on top. What the reMarkable import lands a board's notes on
// (docs/specs/020-import-export/remarkable-import.md "Notes on a board").

import {
  DEFAULT_LAYER_ID,
  isLayerLocked,
  landWorkshopArrivals,
  resolveLayerId,
  tabLayers,
  type Element,
  type ElementId,
  type Layer,
  type Tab,
} from '@livedoc/document';

export type LayerScope = { layers: Layer[]; layer: Layer; made: boolean };

/** The layer a scoped replace lands on: the topmost of that name, else a new one on top. */
export function scopeLayer(
  layers: Layer[] | undefined,
  name: string,
  makeId: () => string,
): LayerScope {
  const stack = tabLayers(layers);
  const found = stack.findLast((l) => l.name === name);
  if (found) return { layers: stack, layer: found, made: false };
  const layer = { id: makeId(), name };
  return { layers: [...stack, layer], layer, made: true };
}

/** The tab with `elements` in place of the scoped layer's, and the layer's elements before (the replace's targets). */
export function replaceLayerElements(
  tab: Tab,
  elements: Element[],
  scope: LayerScope,
): { tab: Tab; targets: ElementId[] } {
  const on = (el: Element) => resolveLayerId(el.layerId, scope.layers) === scope.layer.id;
  const kept = tab.elements.filter((el) => !on(el));
  const landed = elements.map((el) => ({ ...el, layerId: scope.layer.id }));
  const next = landWorkshopArrivals(tab, [...kept, ...landed], 'ops');
  return {
    tab: { ...tab, layers: scope.layers, elements: next },
    targets: tab.elements.filter(on).map((el) => el.id),
  };
}

/** A new tab holding only the layer: the implicit first layer is not made for a tab that never had it. */
export function newTabOnLayer(tab: Tab, scope: LayerScope): Tab {
  const layers = scope.layers.filter((l) => l.id !== DEFAULT_LAYER_ID || !scope.made);
  return {
    ...tab,
    layers,
    elements: tab.elements.map((el) => ({ ...el, layerId: scope.layer.id })),
  };
}

export const layerRefusable = (scope: LayerScope) => isLayerLocked(scope.layer);
