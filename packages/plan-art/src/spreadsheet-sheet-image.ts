// A spreadsheet's sheet as an image (docs/specs/029-sheets/sheet-store.md "Agents in a spreadsheet", Previews): the
// sheet laid out as a Plan Sheet tab is for its image, so it draws through the same renderer and the same PNG step: a
// Sheet framing its cells from A1, or from a range's top-left, the pictures its cells hold in their boxes, and the
// sheet's own images (inserted-objects.md "Images over cells", image elements the renderer fetches as any tab's) and
// charts over them at their cells. A spreadsheet's tab holds no elements of its own, so without this its picture was
// empty. Pure.
import {
  SHEET_COL_HEAD_H,
  SHEET_HEADER_H,
  SHEET_ROW_HEAD_W,
  createShape,
  planPalette,
  type Element,
  type ImageElement,
  type ShapeElement,
  type SheetRenderModel,
  type Tab,
} from '@livedoc/document';
import {
  colWidth,
  layoutIndex,
  splitCellKey,
  renderWindow,
  rowHeights,
  sheetChartTable,
  sheetContentSize,
  type GridRange,
  type SheetChart,
  type SheetImage,
  type Workbook,
} from '@livedoc/sheets';
import { sheetChartElement } from './sheet-chart-element';

// The most an image is on either side, in px, as a Plan Sheet tab's (plan-export-tab.ts).
export const SHEET_PREVIEW_MAX = 4000;
// What a sheet with nothing in it shows: a few columns and rows, so the image reads as a sheet.
const EMPTY_WINDOW = { width: 400, height: 200 };
// The room kept round a chart at the window's edge.
const EDGE = 24;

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

export type SpreadsheetSheetImage = {
  // The sheet laid out as a Plan Sheet tab: its Sheet, then its charts.
  tab: Tab;
  // The Sheet's cells, by sheet id, as renderElementsToSvg takes them (`sheets`).
  sheets: ReadonlyMap<string, SheetRenderModel>;
};

// px along an axis from the position `from` up to `to` (exclusive), hidden lines taking none.
function spanPx(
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

// How strongly a changed cell is tinted in its writer's colour, under its outline in it (D553).
export const CHANGE_TINT_OPACITY = 0.18;

// A changed cell's marks: a tint of its writer's colour, then an outline in it.
function changeMarks(
  id: string,
  colour: string,
  box: { x: number; y: number; width: number; height: number },
): ShapeElement[] {
  const square = (part: string): ShapeElement => ({
    ...createShape('square', box.x, box.y),
    id: `change-${part}-${id}`,
    width: box.width,
    height: box.height,
  });
  return [
    {
      ...square('tint'),
      fillColor: colour,
      strokeColor: 'transparent',
      opacity: CHANGE_TINT_OPACITY,
    },
    { ...square('line'), fillColor: 'transparent', strokeColor: colour, strokeWidth: 'medium' },
  ];
}

// The cell's right and bottom line, left showing past a picture, as the grid draws one under its lines.
const GRID_LINE = 1;

// px from the first of `sizes` up to `to` (exclusive).
const sumTo = (sizes: readonly number[], to: number) => {
  let px = 0;
  for (let i = 0; i < to; i++) px += sizes[i] ?? 0;
  return px;
};

// The pictures the window's cells show (inserted-objects.md "Images in a cell"): each a square-cornered image element
// filling its cell's box, merged cells' summed, kept within the window; the element's `contain` keeps it in
// proportion and centred, as the grid draws it.
function cellPictures(
  model: SheetRenderModel,
  window: { width: number; height: number },
  left: number,
  top: number,
): ImageElement[] {
  const out: ImageElement[] = [];
  for (const cell of model.cells) {
    if (!cell.picture) continue;
    const x = sumTo(model.colWidths, cell.c);
    const y = sumTo(model.rowHeights, cell.r);
    const w = sumTo(model.colWidths, cell.c + (cell.colSpan ?? 1)) - x;
    const h = sumTo(model.rowHeights, cell.r + (cell.rowSpan ?? 1)) - y;
    out.push({
      id: `cell-picture-${cell.r}-${cell.c}`,
      type: 'image',
      x: left + x,
      y: top + y,
      width: Math.min(w, window.width - x) - GRID_LINE,
      height: Math.min(h, window.height - y) - GRID_LINE,
      imageId: cell.picture.id,
      borderRadius: 'none',
      ...(cell.picture.alt ? { alt: cell.picture.alt } : {}),
    });
  }
  return out;
}

export function spreadsheetSheetImage(
  wb: Workbook,
  sheetId: string,
  tab: { id: string; name: string },
  opts: {
    range?: GridRange;
    font?: string;
    // A version's changed cells (review.md "Version history", D553): by cell key, its writer's colour.
    changes?: ReadonlyMap<string, string>;
  } = {},
): SpreadsheetSheetImage | null {
  const sheet = wb.sheet(sheetId);
  if (!sheet) return null;
  const { layout } = sheet;
  const ix = layoutIndex(layout);
  const heightOf = rowHeights(wb, sheetId, opts.font);
  const widthOf = (id: string) => colWidth(layout, id);
  const range = opts.range;
  const origin = { r: range?.r1 ?? 0, c: range?.c1 ?? 0 };
  // An object's px from the window's top-left: its cell's corner and its offsets.
  const placed = (chart: SheetChart | SheetImage) => {
    const r = ix.rowPos.get(chart.at.r);
    const c = ix.colPos.get(chart.at.c);
    if (r === undefined || c === undefined || r < origin.r || c < origin.c) return null;
    return {
      x: spanPx(layout.cols, ix.hiddenCols, widthOf, origin.c, c) + chart.at.dx,
      y: spanPx(layout.rows, ix.hiddenRows, heightOf, origin.r, r) + chart.at.dy,
    };
  };
  const charts = (layout.objects ?? []).filter((x): x is SheetChart => x.kind === 'chart');
  const images = (layout.objects ?? []).filter((x): x is SheetImage => x.kind === 'image');
  let window: { width: number; height: number };
  if (range) {
    window = {
      width: spanPx(layout.cols, ix.hiddenCols, widthOf, range.c1, range.c2 + 1),
      height: spanPx(layout.rows, ix.hiddenRows, heightOf, range.r1, range.r2 + 1),
    };
  } else {
    // The whole sheet: its filled cells and every chart it holds, as its tab shows them.
    window = { ...(sheetContentSize(wb, sheetId, opts.font) ?? EMPTY_WINDOW) };
    for (const chart of [...images, ...charts]) {
      const at = placed(chart);
      if (!at) continue;
      window.width = Math.max(window.width, at.x + chart.width + EDGE);
      window.height = Math.max(window.height, at.y + chart.height + EDGE);
    }
  }
  window = {
    width: Math.max(1, Math.min(window.width, SHEET_PREVIEW_MAX - SHEET_ROW_HEAD_W)),
    height: Math.max(
      1,
      Math.min(window.height, SHEET_PREVIEW_MAX - SHEET_HEADER_H - SHEET_COL_HEAD_H),
    ),
  };
  const model = renderWindow(wb, sheetId, window, wb.locale, opts.font, origin)!;
  const frame = {
    ...createShape('plan-sheet', 0, 0),
    id: `preview-${sheetId}`,
    width: window.width + SHEET_ROW_HEAD_W,
    height: window.height + SHEET_HEADER_H + SHEET_COL_HEAD_H,
    planSheet: { sheetId },
  } as Element;
  const left = SHEET_ROW_HEAD_W;
  const top = SHEET_HEADER_H + SHEET_COL_HEAD_H;
  const drawn: Element[] = [...cellPictures(model, window, left, top)];
  if (opts.changes)
    for (const [key, colour] of opts.changes) {
      const { r, c } = splitCellKey(key);
      const rp = ix.rowPos.get(r);
      const cp = ix.colPos.get(c);
      if (rp === undefined || cp === undefined || rp < origin.r || cp < origin.c) continue;
      if (ix.hiddenRows.has(r) || ix.hiddenCols.has(c)) continue;
      const x = spanPx(layout.cols, ix.hiddenCols, widthOf, origin.c, cp);
      const y = spanPx(layout.rows, ix.hiddenRows, heightOf, origin.r, rp);
      if (x >= window.width || y >= window.height) continue;
      drawn.push(
        ...changeMarks(`${r}-${c}`, colour, {
          x: left + x,
          y: top + y,
          width: Math.min(widthOf(c), window.width - x),
          height: Math.min(heightOf(r), window.height - y),
        }),
      );
    }
  // Images under the charts, as the grid draws them; one drawn only when its corner is in the window.
  for (const image of images) {
    const at = placed(image);
    if (!at || at.x >= window.width || at.y >= window.height) continue;
    const el: ImageElement = {
      id: `image-${image.id}`,
      type: 'image',
      x: left + at.x,
      y: top + at.y,
      width: image.width,
      height: image.height,
      imageId: image.imageId,
      ...(image.alt ? { alt: image.alt } : {}),
    };
    drawn.push(el);
  }
  for (const chart of charts) {
    const at = placed(chart);
    // A chart drawn only when its corner is in the window.
    if (!at || at.x >= window.width || at.y >= window.height) continue;
    const table = chart.range
      ? sheetChartTable(
          wb,
          { sheetId, range: chart.range, ...(chart.cols ? { cols: chart.cols } : {}) },
          wb.locale,
        )
      : null;
    const el = sheetChartElement(chart, sheetId, table, at);
    const x = left + at.x;
    const y = top + at.y;
    drawn.push(chartCard(chart, x, y), { ...el, x, y });
  }
  return {
    tab: { id: tab.id, name: tab.name, kind: 'sheet', elements: [frame, ...drawn] },
    sheets: new Map([[sheetId, model]]),
  };
}
