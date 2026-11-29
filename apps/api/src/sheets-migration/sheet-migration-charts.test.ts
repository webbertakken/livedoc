import type { ShapeElement } from '@livedoc/document';
import type { SheetLayout } from '@livedoc/sheets';
import { describe, expect, it } from 'vitest';
import { migrationChartOf } from './sheet-migration-charts';

// docs/specs/029-sheets/migration.md "In place": a chart anchored in a Sheet becomes a chart of that sheet at the same
// place, its type, range, columns and look kept.

const layout: SheetLayout = {
  rows: ['raaa', 'rbbb', 'rccc'],
  cols: ['caaa', 'cbbb', 'cccc', 'cddd'],
};
const range = { r1: 'raaa', c1: 'caaa', r2: 'rccc', c2: 'cccc' };

const element = (extra: Partial<ShapeElement> = {}) =>
  ({
    id: 'ch1',
    type: 'shape',
    shape: 'bar-chart',
    x: 0,
    y: 0,
    width: 420,
    height: 280,
    chartSource: { sheetId: 'sheetAAA1', range },
    sheetAnchor: { x: 30, y: 40 },
    ...extra,
  }) as ShapeElement;

describe('migrationChartOf', () => {
  it('keeps its type, range, size and place in the sheet', () => {
    expect(migrationChartOf(element(), layout)).toEqual({
      x: 30,
      y: 40,
      chart: { type: 'column', range, width: 420, height: 280, axis: false, legend: 'right' },
    });
  });

  it('reads its type from its kind and variant', () => {
    expect(
      migrationChartOf(element({ shape: 'line-chart', chartVariant: 'area' }), layout)?.chart.type,
    ).toBe('area');
    expect(
      migrationChartOf(element({ shape: 'pie-chart', chartVariant: 'doughnut' }), layout)?.chart
        .type,
    ).toBe('doughnut');
  });

  it('keeps its look: palette, legend, values, axis, stacking, smooth line and titles', () => {
    const chart = migrationChartOf(
      element({
        shape: 'line-chart',
        chartPalette: 'ocean' as ShapeElement['chartPalette'],
        chartLegendPosition: 'bottom',
        chartValues: true,
        chartAxis: true,
        chartStack: 'percent',
        chartSmooth: true,
        chartTitle: 'Spend',
        chartAxisTitles: { x: 'Month', y: 'EUR' },
      }),
      layout,
    )?.chart;
    expect(chart).toMatchObject({
      palette: 'ocean',
      legend: 'bottom',
      values: true,
      stack: 'percent',
      smooth: true,
      title: 'Spend',
      xTitle: 'Month',
      yTitle: 'EUR',
    });
    // The element's axis is off unless shown; the sheet chart's shown unless false.
    expect(chart).not.toHaveProperty('axis');
  });

  it('reads a legend switched off as none', () => {
    expect(migrationChartOf(element({ chartLegend: false }), layout)?.chart.legend).toBe('none');
  });

  it("keeps each series' look on its column: the range's columns after the label column", () => {
    const chart = migrationChartOf(
      element({
        shape: 'line-chart',
        chartVariant: 'combo',
        lineSeries: [
          { name: 'A', values: [], color: '#ff0000', type: 'column' },
          { name: 'B', values: [], axis: 'right', line: true },
        ],
      }),
      layout,
    )?.chart;
    expect(chart?.series).toEqual({
      cbbb: { color: '#ff0000', type: 'column' },
      cccc: { right: true, line: true },
    });
  });

  it('keeps the columns it was drawn from, and maps series onto them', () => {
    const chart = migrationChartOf(
      element({
        shape: 'line-chart',
        chartSource: { sheetId: 'sheetAAA1', range, cols: ['caaa', 'cccc'] },
        lineSeries: [{ name: 'B', values: [], color: '#00ff00' }],
      }),
      layout,
    )?.chart;
    expect(chart).toMatchObject({ cols: ['caaa', 'cccc'], series: { cccc: { color: '#00ff00' } } });
  });

  it('leaves out a series with no look, and a series past the columns', () => {
    const chart = migrationChartOf(
      element({
        shape: 'line-chart',
        lineSeries: [
          { name: 'A', values: [] },
          { name: 'B', values: [], color: '#0000ff' },
          { name: 'C', values: [], color: '#ffffff' },
        ],
      }),
      layout,
    )?.chart;
    expect(chart?.series).toEqual({ cccc: { color: '#0000ff' } });
  });

  it('answers null for an element that is not a chart anchored in a Sheet', () => {
    expect(migrationChartOf(element({ shape: 'rectangle' }), layout)).toBeNull();
    expect(migrationChartOf(element({ sheetAnchor: undefined }), layout)).toBeNull();
    expect(migrationChartOf(element({ chartSource: undefined }), layout)).toBeNull();
  });

  it('reads a range whose columns are gone as no series columns', () => {
    const gone = { r1: 'raaa', c1: 'cgone', r2: 'rccc', c2: 'cccc' };
    const chart = migrationChartOf(
      element({
        shape: 'line-chart',
        chartSource: { sheetId: 'sheetAAA1', range: gone },
        lineSeries: [{ name: 'A', values: [], color: '#ff0000' }],
      }),
      layout,
    )?.chart;
    expect(chart?.range).toEqual(gone);
    expect(chart).not.toHaveProperty('series');
  });
});
