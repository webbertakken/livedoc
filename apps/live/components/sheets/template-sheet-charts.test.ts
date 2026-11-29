import { describe, expect, it } from 'vitest';
import { templateSheetWithCharts } from '@livedoc/sheets';
import { templateChartElements } from './template-sheet-charts';

// docs/specs/029-sheets/sheet-store.md "Template starts": a stored start's charts, anchored in its Sheet.
describe('templateChartElements', () => {
  it('places each chart over the Sheet’s top right, anchored in it with its first read', () => {
    const built = templateSheetWithCharts({
      id: 'sheet1',
      tabId: 't1',
      start: 'budget-planner',
      now: Date.UTC(2026, 9, 8),
      dark: false,
    });
    expect(built?.charts.length).toBeGreaterThan(0);
    const host = { x: 0, y: 0, width: 960, height: 560 };
    const [chart] = templateChartElements(host, 'sheet1', built!.charts);
    expect(chart?.chartSource?.sheetId).toBe('sheet1');
    expect(chart?.sheetAnchor).toBeDefined();
    expect(chart!.x + chart!.width).toBeLessThanOrEqual(host.x + host.width);
    expect(chart!.y).toBeGreaterThanOrEqual(host.y);
  });
});
