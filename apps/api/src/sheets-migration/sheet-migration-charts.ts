// A chart element anchored in a Plan Sheet as the Sheets migration reads it (docs/specs/029-sheets/migration.md
// "In place"): its sheet chart's model, type, range, columns and look kept, and its px in the Sheet, for
// `convertSheetMigration` to place at a cell. Pure; the element's meanings mapped onto the sheet chart's:
// - its axis is off unless shown (`chartAxis`), a sheet chart's shown unless `axis: false`;
// - its legend is on, at the right, unless switched off (`chartLegend: false`, the sheet chart's `none`);
// - each series' look (colour, line, right-hand axis, Combo type) lands on its value column: the range's columns (or
//   the columns it was drawn from) after the label column, in order.
import { chartTypeOf, type Element, type LineSeries } from '@livedoc/document';
import {
  layoutIndex,
  type MigrationChart,
  type SheetChartSeriesLook,
  type SheetLayout,
} from '@livedoc/sheets';

type Look = MigrationChart['chart'];

// The columns a range spans, in sheet order; none when a corner column is gone.
function rangeCols(layout: SheetLayout, c1: string, c2: string): string[] {
  const ix = layoutIndex(layout);
  const a = ix.colPos.get(c1);
  const b = ix.colPos.get(c2);
  if (a === undefined || b === undefined) return [];
  return layout.cols.slice(Math.min(a, b), Math.max(a, b) + 1);
}

function seriesLook(s: LineSeries): SheetChartSeriesLook | null {
  const look: SheetChartSeriesLook = {
    ...(s.color ? { color: s.color } : {}),
    ...(s.line ? { line: true as const } : {}),
    ...(s.axis === 'right' ? { right: true as const } : {}),
    ...(s.type ? { type: s.type } : {}),
  };
  return Object.keys(look).length ? look : null;
}

function seriesOf(
  series: readonly LineSeries[] | undefined,
  valueCols: readonly string[],
): Look['series'] {
  const out: Record<string, SheetChartSeriesLook> = {};
  for (const [i, s] of (series ?? []).entries()) {
    const col = valueCols[i];
    const look = seriesLook(s);
    if (col && look) out[col] = look;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The sheet chart a chart element anchored in a Sheet becomes, or null for any other element. */
export function migrationChartOf(el: Element, layout: SheetLayout): MigrationChart | null {
  if (el.type !== 'shape' || !el.chartSource || !el.sheetAnchor) return null;
  const type = chartTypeOf(el);
  if (!type) return null;
  const { range, cols } = el.chartSource;
  const drawn = cols ?? rangeCols(layout, range.c1, range.c2);
  const series = seriesOf(el.lineSeries, drawn.slice(1));
  const titles = el.chartAxisTitles;
  const chart: Look = {
    type,
    range,
    width: el.width,
    height: el.height,
    ...(cols ? { cols: [...cols] } : {}),
    ...(el.chartPalette ? { palette: el.chartPalette } : {}),
    legend: el.chartLegend === false ? 'none' : (el.chartLegendPosition ?? 'right'),
    ...(el.chartValues ? { values: true as const } : {}),
    ...(el.chartAxis ? {} : { axis: false as const }),
    ...(el.chartStack ? { stack: el.chartStack } : {}),
    ...(el.chartSmooth ? { smooth: true as const } : {}),
    ...(el.chartTitle?.trim() ? { title: el.chartTitle } : {}),
    ...(titles?.x?.trim() ? { xTitle: titles.x } : {}),
    ...(titles?.y?.trim() ? { yTitle: titles.y } : {}),
    ...(series ? { series } : {}),
  };
  return { chart, x: el.sheetAnchor.x, y: el.sheetAnchor.y };
}
