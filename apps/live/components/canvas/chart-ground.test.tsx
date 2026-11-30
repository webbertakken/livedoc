// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import {
  contrastRatio,
  createShape,
  CHART_MARK_CONTRAST,
  type ShapeElement,
} from '@livedoc/document';
import { LineChartView } from './LineChartView';
import { PieChartView } from './PieChartView';
import { exportChartInk } from '@/lib/export-chart-ink';

// A chart view handed the tones it sits on draws its series adapted to them (chartFrame's ground).
const DARK = '#0f172a';
const chart = {
  ...createShape('line-chart', 40, 300),
  id: 'c',
  width: 300,
  height: 200,
  lineSeries: [{ name: 'Revenue', values: [1, 2, 3], color: '#334155' }],
  lineCategories: ['Jan', 'Feb', 'Mar'],
} as ShapeElement;

describe('chart grounds on the canvas', () => {
  it('a line chart on a dark ground draws its dark series light enough to read', () => {
    const { container } = render(
      <LineChartView element={chart} textColor="#e2e8f0" ground={[DARK]} />,
    );
    const stroke = container.querySelector('path[stroke-linejoin]')!.getAttribute('stroke')!;
    expect(stroke).not.toBe('#334155');
    expect(contrastRatio(stroke, DARK)).toBeGreaterThanOrEqual(CHART_MARK_CONTRAST);
  });

  it('a pie with no ground keeps its colours', () => {
    const pie = {
      ...createShape('pie-chart', 0, 0),
      width: 200,
      height: 200,
      pieSlices: [
        { label: 'A', value: 1, color: '#334155' },
        { label: 'B', value: 1, color: '#1e293b' },
      ],
    } as ShapeElement;
    const fills = [
      ...render(<PieChartView element={pie} textColor="#000" />).container.querySelectorAll('path'),
    ].map((p) => p.getAttribute('fill'));
    expect(fills).toEqual(['#334155', '#1e293b']);
  });

  it('the export takes the theme ramp the canvas draws in', () => {
    expect(exportChartInk({ theme: undefined }).chartPalette.length).toBeGreaterThan(0);
  });
});
