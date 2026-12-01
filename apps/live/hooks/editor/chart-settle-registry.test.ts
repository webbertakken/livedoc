import { createFlowchartStart, createShape, type Element } from '@livedoc/document';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerChartSettle, settleCharts } from './chart-settle-registry';

const debugLog = vi.fn<(...a: unknown[]) => void>();
vi.mock('@/lib/debug-log', () => ({ debugLog: (...a: unknown[]) => debugLog(...a) }));

// A commit lays a flowchart out again only through the settle the canvas state registers
// (docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state", Growth; flowchart.md D171).
describe('chart-settle-registry', () => {
  const locked = () => new Set<string>();
  const box = createShape('square', 0, 0) as Element;
  const step = createFlowchartStart(0, 0) as Element;
  let releases: (() => void)[] = [];

  beforeEach(() => debugLog.mockClear());
  afterEach(() => {
    for (const release of releases) release();
    releases = [];
  });

  it('keeps the commit as it came while none is registered, saying so when the tab holds a chart', () => {
    const after = [step];
    expect(settleCharts('t1', [], after, locked)).toBe(after);
    expect(debugLog).toHaveBeenCalledWith('[canvas-state] chart settle absent tab=t1');
  });

  it('logs nothing for a tab without a chart', () => {
    const after = [box];
    expect(settleCharts('t1', [], after, locked)).toBe(after);
    expect(debugLog).not.toHaveBeenCalled();
  });

  it('runs the registered settle with the tab before and after the commit', () => {
    const settled = [box];
    const settle = vi.fn(() => settled);
    releases.push(registerChartSettle(settle));
    const before = [step];
    const after = [step, box];
    expect(settleCharts('t1', before, after, locked)).toBe(settled);
    expect(settle).toHaveBeenCalledWith(before, after, locked);
    expect(debugLog).not.toHaveBeenCalled();
  });

  it('keeps a newer settle when an older one is released', () => {
    const older = vi.fn((_b: readonly Element[], a: Element[]) => a);
    const newer = vi.fn((_b: readonly Element[], a: Element[]) => a);
    const releaseOlder = registerChartSettle(older);
    releases.push(registerChartSettle(newer));
    releaseOlder();
    settleCharts('t1', [], [step], locked);
    expect(newer).toHaveBeenCalledTimes(1);
    expect(older).not.toHaveBeenCalled();
  });

  it('runs none once released', () => {
    const settle = vi.fn((_b: readonly Element[], a: Element[]) => a);
    registerChartSettle(settle)();
    settleCharts('t1', [], [step], locked);
    expect(settle).not.toHaveBeenCalled();
  });
});
