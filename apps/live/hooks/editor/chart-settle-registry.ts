import { isFlowchartStep, type Element } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';

// What lays a flowchart out again when a commit changes its structure (docs/specs/006-document/kinds-outside-the-canvas.md
// "The editor's state", Growth; docs/specs/009-elements/flowchart.md D171): the core's commit runs it, the canvas state
// registers it while mounted, so the auto layout it needs loads with the canvas's code. Nothing here imports the
// canvas or the layout.

/** A tab's elements after a commit, with every chart whose structure changed since `before` laid out again. */
export type ChartSettle = (
  before: readonly Element[],
  after: Element[],
  locked: () => ReadonlySet<string>,
) => Element[];

let current: ChartSettle | null = null;

/** Registers the canvas's settle; the release takes it away (only if it is still the one registered). */
export function registerChartSettle(settle: ChartSettle): () => void {
  current = settle;
  return () => {
    if (current === settle) current = null;
  };
}

/**
 * One committed tab's elements settled by the registered settle. With none registered nothing on a canvas can have
 * changed a chart, so `after` is kept as it came, logged when it holds one.
 */
export function settleCharts(
  tabId: string,
  before: readonly Element[],
  after: Element[],
  locked: () => ReadonlySet<string>,
): Element[] {
  if (current) return current(before, after, locked);
  if (after.some(isFlowchartStep)) debugLog(`[canvas-state] chart settle absent tab=${tabId}`);
  return after;
}
