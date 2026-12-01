// A printed page's charts and images over cells (docs/specs/029-sheets/files-and-print.md "Print", D701): each placed
// where it sits over the cells, at the print's scale, and cut to the part over the page's cells, so one a page break
// crosses goes on over the next page; the repeated frozen rows and columns carry their part only on the first pages.
// Images under charts, as the grid draws them; a chart on its card, in light colours, as an SVG of its own. Placement
// and drawing are the sheet image's (@livedoc/plan-art). Pure.
import { renderElementsToSvg } from '@livedoc/document';
import { sheetChartElements, sheetObjectPlacer, sheetOverCellObjects } from '@livedoc/plan-art';
import {
  colWidth,
  PX_PER_POINT,
  rowHeights,
  type PrintPage,
  type SheetChart,
  type SheetImage,
  type Workbook,
} from '@livedoc/sheets';

/** A box on the page, in points from its top left. */
export type PrintBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/**
 * A picture on a printed page, drawn by the app: a chart as an SVG, or a gallery image by its id, filling its box or
 * kept in proportion in it; `box` is the whole of it, `clip` the part that prints.
 */
export type PrintObject = {
  readonly id: string;
  readonly draw:
    | { readonly kind: 'chart'; readonly svg: string }
    | { readonly kind: 'image'; readonly imageId: string; readonly fit: 'fill' | 'contain' };
  readonly box: PrintBox;
  readonly clip: PrintBox;
};

/** One block of the page: its lines, where it starts on the block in sheet px, and whether objects draw over it. */
type Block = {
  readonly rows: readonly number[];
  readonly cols: readonly number[];
  readonly x: number;
  readonly y: number;
  readonly carries: boolean;
};

/** A chart as an SVG of its own, its view its card's box from (0, 0). */
export function chartSvg(wb: Workbook, sheetId: string, chart: SheetChart): string {
  const elements = sheetChartElements(wb, sheetId, chart, { x: 0, y: 0 }, 0, 0);
  return renderElementsToSvg(
    { id: `print-${chart.id}`, name: chart.title ?? 'Chart', kind: 'sheet', elements },
    { padding: 0, background: 'transparent' },
  );
}

export function printObjects(input: {
  readonly wb: Workbook;
  readonly page: PrintPage;
  readonly scale: number;
  readonly font: string;
  /** Where the page's block of cells starts, in points. */
  readonly left: number;
  readonly top: number;
}): PrintObject[] {
  const { wb, page, scale, font } = input;
  const sheet = wb.sheet(page.sheetId);
  const placed = sheetObjectPlacer(wb, page.sheetId, { font });
  if (!sheet || !placed) return [];
  const { images, charts } = sheetOverCellObjects(sheet.layout);
  if (!images.length && !charts.length) return [];
  const { layout } = sheet;
  const heightOf = rowHeights(wb, page.sheetId, font);
  const widthOf = (at: number) => colWidth(layout, layout.cols[at]!);
  const tallOf = (at: number) => heightOf(layout.rows[at]!);
  const sum = (lines: readonly number[], size: (at: number) => number) =>
    lines.reduce((total, at) => total + size(at), 0);
  // Where a line starts from A1's corner, the lines shown before it summed.
  const startOf = (
    at: number,
    count: number,
    shown: (p: number) => boolean,
    size: (p: number) => number,
  ) => {
    let px = 0;
    for (let p = 0; p < Math.min(at, count); p++) if (shown(p)) px += size(p);
    return px;
  };
  const hiddenRows = new Set(layout.hiddenRows ?? []);
  const hiddenCols = new Set(layout.hiddenCols ?? []);
  const rowStart = (at: number) =>
    startOf(at, layout.rows.length, (p) => !hiddenRows.has(layout.rows[p]!), tallOf);
  const colStart = (at: number) =>
    startOf(at, layout.cols.length, (p) => !hiddenCols.has(layout.cols[p]!), widthOf);
  const repeatW = sum(page.repeatCols, widthOf);
  const repeatH = sum(page.repeatRows, tallOf);
  const blocks: Block[] = [
    {
      rows: page.repeatRows,
      cols: page.repeatCols,
      x: 0,
      y: 0,
      carries: !page.band.r && !page.band.c,
    },
    { rows: page.repeatRows, cols: page.cols, x: repeatW, y: 0, carries: !page.band.r },
    { rows: page.rows, cols: page.repeatCols, x: 0, y: repeatH, carries: !page.band.c },
    { rows: page.rows, cols: page.cols, x: repeatW, y: repeatH, carries: true },
  ];
  const pt = (px: number) => (px * scale) / PX_PER_POINT;
  const out: PrintObject[] = [];
  const draw = (object: SheetImage | SheetChart, made: () => PrintObject['draw']) => {
    const at = placed(object);
    if (!at) return;
    blocks.forEach((block, index) => {
      if (!block.carries || !block.rows.length || !block.cols.length) return;
      // The block's cells from A1's corner.
      const x0 = colStart(block.cols[0]!);
      const y0 = rowStart(block.rows[0]!);
      const x1 = x0 + sum(block.cols, widthOf);
      const y1 = y0 + sum(block.rows, tallOf);
      const cut = {
        x0: Math.max(x0, at.x),
        y0: Math.max(y0, at.y),
        x1: Math.min(x1, at.x + object.width),
        y1: Math.min(y1, at.y + object.height),
      };
      if (cut.x1 <= cut.x0 || cut.y1 <= cut.y0) return;
      const onPage = (x: number, y: number) => ({
        x: input.left + pt(block.x + x - x0),
        y: input.top + pt(block.y + y - y0),
      });
      out.push({
        id: `${object.id}-${index}`,
        draw: made(),
        box: { ...onPage(at.x, at.y), width: pt(object.width), height: pt(object.height) },
        clip: {
          ...onPage(cut.x0, cut.y0),
          width: pt(cut.x1 - cut.x0),
          height: pt(cut.y1 - cut.y0),
        },
      });
    });
  };
  for (const image of images)
    draw(image, () => ({ kind: 'image', imageId: image.imageId, fit: 'fill' }));
  for (const chart of charts) {
    let svg: string | undefined;
    draw(chart, () => ({ kind: 'chart', svg: (svg ??= chartSvg(wb, page.sheetId, chart)) }));
  }
  return out;
}
