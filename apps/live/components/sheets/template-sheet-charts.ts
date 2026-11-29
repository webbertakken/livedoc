// The charts a template's Sheet places beside it (docs/specs/029-sheets/sheet-store.md "Template starts"): a Plan
// Sheet stored with its `start` and no sheet yet is made by the first editor to draw it (useSheetModel), its
// template's charts added beside it here.
import { chartFieldsFromTable, createShape, type ShapeElement } from '@livedoc/document';
import type { templateSheetWithCharts } from '@livedoc/sheets';
// Where a template's chart sits on the canvas, for what does not draw the grid (exports, agents): over its Sheet's
// top right, as Insert Chart places one (sheet.md "Charts"); the Sheet draws it at its anchor.
const CHART_INSET_PX = 24;
const CHART_TOP_PX = 120;

// The chart elements a template's charts make beside its Sheet `sheetEl` (sheet.md "Charts"): each anchored in the
// Sheet, carrying its first read and its accent's palette, its canvas place over the Sheet's top right.
export function templateChartElements(
  sheetEl: { x: number; y: number; width: number; height: number },
  sheetId: string,
  charts: NonNullable<ReturnType<typeof templateSheetWithCharts>>['charts'],
): ShapeElement[] {
  return charts.map((ch) => {
    const base: ShapeElement = {
      ...createShape(ch.kind, 0, 0),
      width: ch.width,
      height: ch.height,
      chartSource: { sheetId, range: ch.range, ...(ch.cols ? { cols: ch.cols } : {}) },
      sheetAnchor: ch.anchor,
      chartPalette: ch.palette,
    };
    return {
      ...base,
      ...chartFieldsFromTable(base, ch.table),
      x: Math.max(sheetEl.x, sheetEl.x + sheetEl.width - CHART_INSET_PX - ch.width),
      y: sheetEl.y + Math.min(CHART_TOP_PX, Math.max(0, sheetEl.height - ch.height)),
    };
  });
}
