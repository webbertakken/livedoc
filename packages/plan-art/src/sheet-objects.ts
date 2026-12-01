// A spreadsheet's charts and images over cells as drawn elements (docs/specs/029-sheets/inserted-objects.md "Images over
// cells", charts.md "The model"): where each sits, px from a corner cell over the lines shown, and the elements that
// draw it there; an image as an image element by its gallery id, a chart on the card the grid sets it on. A sheet's
// image and its printed pages place and draw them alike. Pure.
import {
  createShape,
  planPalette,
  renderElementsToSvg,
  type Element,
  type ImageElement,
  type ShapeElement,
} from '@livedoc/document';
import {
  colWidth,
  layoutIndex,
  rowHeights,
  sheetChartTable,
  type SheetChart,
  type SheetImage,
  type Workbook,
} from '@livedoc/sheets';
import { sheetChartElement } from './sheet-chart-element';

/** A sheet's images over cells and its charts, each in its sheet's order: images draw under charts, as the grid's. */
export function sheetOverCellObjects(layout: { readonly objects?: readonly unknown[] }): {
  images: SheetImage[];
  charts: SheetChart[];
} {
  const objects = (layout.objects ?? []) as readonly (SheetImage | SheetChart | { kind: string })[];
  return {
    images: objects.filter((x): x is SheetImage => x.kind === 'image'),
    charts: objects.filter((x): x is SheetChart => x.kind === 'chart'),
  };
}

/** px along an axis from the position `from` up to `to` (exclusive), hidden lines taking none. */
export function shownSpanPx(
  ids: readonly string[],
  hidden: ReadonlySet<string>,
  size: (id: string) => number,
  from: number,
  to: number,
): number {
  let px = 0;
  for (let i = from; i < to; i++) if (!hidden.has(ids[i]!)) px += size(ids[i]!);
  return px;
}

/**
 * Where a sheet's objects sit: an object's px from the corner of the cell at `origin` (positions, A1 without), its
 * anchor cell's corner and its offsets; null for one whose anchor is gone or above or left of the origin. Null for a
 * sheet the workbook does not hold.
 */
export function sheetObjectPlacer(
  wb: Workbook,
  sheetId: string,
  opts: {
    readonly origin?: { readonly r: number; readonly c: number };
    readonly font?: string;
  } = {},
): ((object: SheetChart | SheetImage) => { x: number; y: number } | null) | null {
  const sheet = wb.sheet(sheetId);
  if (!sheet) return null;
  const { layout } = sheet;
  const ix = layoutIndex(layout);
  const heightOf = rowHeights(wb, sheetId, opts.font);
  const widthOf = (id: string) => colWidth(layout, id);
  const origin = opts.origin ?? { r: 0, c: 0 };
  return (object) => {
    const r = ix.rowPos.get(object.at.r);
    const c = ix.colPos.get(object.at.c);
    if (r === undefined || c === undefined || r < origin.r || c < origin.c) return null;
    return {
      x: shownSpanPx(layout.cols, ix.hiddenCols, widthOf, origin.c, c) + object.at.dx,
      y: shownSpanPx(layout.rows, ix.hiddenRows, heightOf, origin.r, r) + object.at.dy,
    };
  };
}

/** An image over cells as an image element at (x, y), its box its own. */
export function sheetImageElement(image: SheetImage, x: number, y: number): ImageElement {
  return {
    id: `image-${image.id}`,
    type: 'image',
    x,
    y,
    width: image.width,
    height: image.height,
    imageId: image.imageId,
    ...(image.alt ? { alt: image.alt } : {}),
  };
}

// The card a chart sits on, as the spreadsheet draws it over its cells (SheetChartsLayer's card): the light paper's
// surface and border. A chart draws only its marks, so without it the grid's lines showed through.
function chartCard(chart: SheetChart, x: number, y: number): ShapeElement {
  const paper = planPalette('light');
  return {
    ...createShape('square', x, y),
    id: `card-${chart.id}`,
    width: chart.width,
    height: chart.height,
    fillColor: paper.surface,
    strokeColor: paper.border,
    strokeWidth: 'thin',
  };
}

/**
 * A chart as drawn at (x, y): its card, then the chart element over it, its data the table its range holds now in
 * the sheet `sheetId`. `at` is where it sits from A1's corner, which the element keeps.
 */
export function sheetChartElements(
  wb: Workbook,
  sheetId: string,
  chart: SheetChart,
  at: { readonly x: number; readonly y: number },
  x: number,
  y: number,
): [ShapeElement, Element] {
  const table = chart.range
    ? sheetChartTable(
        wb,
        { sheetId, range: chart.range, ...(chart.cols ? { cols: chart.cols } : {}) },
        wb.locale,
      )
    : null;
  const el = sheetChartElement(chart, sheetId, table, at);
  return [chartCard(chart, x, y), { ...el, x, y }];
}

/** A chart as an SVG of its own, its view its card's box from (0, 0). */
export function sheetChartSvg(wb: Workbook, sheetId: string, chart: SheetChart): string {
  const elements = sheetChartElements(wb, sheetId, chart, { x: 0, y: 0 }, 0, 0);
  return renderElementsToSvg(
    { id: `chart-${chart.id}`, name: chart.title ?? 'Chart', kind: 'sheet', elements },
    { padding: 0, background: 'transparent' },
  );
}
