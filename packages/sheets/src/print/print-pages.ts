// A sheet split into printed pages (docs/specs/029-sheets/files-and-print.md "Print", D595): its cells from A1 to the
// last filled one, or a range, in rows and columns not hidden, scaled as the settings ask, then cut into whole
// columns across a page's width and whole rows down its height; the frozen rows and columns repeated on every page
// where the settings say. Each page names the row and column positions it shows. Pure.
import { colWidth, layoutIndex } from '../layout';
import { rowHeights } from '../row-fit';
import { sheetContentExtent } from '../engine/render';
import type { Workbook } from '../engine/workbook';
import { pageGeometry, type ResolvedPrint } from './print-settings';

/** The most pages one print makes (spec "Limits"). */
export const SHEET_PRINT_PAGES_MAX = 1000;
/** A sheet's px per printed point: a px is a 96th of an inch, a point a 72nd. */
export const PX_PER_POINT = 4 / 3;

/** Positions, inclusive: the cells a print covers. */
export type PrintArea = {
  readonly r1: number;
  readonly c1: number;
  readonly r2: number;
  readonly c2: number;
};

/** One page: the positions it shows, the repeated ones drawn first. */
export type PrintPage = {
  readonly sheetId: string;
  readonly rows: readonly number[];
  readonly cols: readonly number[];
  readonly repeatRows: readonly number[];
  readonly repeatCols: readonly number[];
};

/** A sheet's pages, the scale its cells print at, and how many pages it makes (none listed past `budget`). */
export type SheetPrintLayout = {
  readonly sheetId: string;
  readonly scale: number;
  readonly pageCount: number;
  readonly pages: readonly PrintPage[];
};

/** A line's position and its size in px. */
type Line = { readonly at: number; readonly px: number };

const sum = (lines: readonly Line[]) => lines.reduce((total, line) => total + line.px, 0);

// Whole lines into bands of at most `room` px, each band at least one line (D595).
function bands(lines: readonly Line[], room: number): Line[][] {
  const out: Line[][] = [];
  let band: Line[] = [];
  let used = 0;
  for (const line of lines) {
    if (band.length && used + line.px > room + 1e-6) {
      out.push(band);
      band = [];
      used = 0;
    }
    band.push(line);
    used += line.px;
  }
  if (band.length) out.push(band);
  return out;
}

function scaleOf(
  resolved: ResolvedPrint,
  room: { width: number; height: number },
  whole: { width: number; height: number },
): number {
  const fit = (roomPx: number, wholePx: number) => (wholePx > roomPx ? roomPx / wholePx : 1);
  const { scale } = resolved;
  if (typeof scale === 'object') return scale.percent / 100;
  if (scale === 'width') return fit(room.width, whole.width);
  if (scale === 'height') return fit(room.height, whole.height);
  if (scale === 'page')
    return Math.min(fit(room.width, whole.width), fit(room.height, whole.height));
  return 1;
}

export function sheetPrintLayout(
  wb: Workbook,
  sheetId: string,
  resolved: ResolvedPrint,
  opts: { readonly area?: PrintArea; readonly font?: string; readonly budget?: number } = {},
): SheetPrintLayout | null {
  const sheet = wb.sheet(sheetId);
  if (!sheet) return null;
  const { layout } = sheet;
  const ix = layoutIndex(layout);
  const heightOf = rowHeights(wb, sheetId, opts.font);
  const extent = sheetContentExtent(wb, sheetId);
  const area =
    opts.area ??
    (extent ? { r1: 0, c1: 0, r2: extent.lastRow, c2: Math.max(0, extent.lastCol) } : null);
  const empty: PrintPage = { sheetId, rows: [], cols: [], repeatRows: [], repeatCols: [] };
  if (!area) return { sheetId, scale: 1, pageCount: 1, pages: [empty] };
  const linesOf = (
    ids: readonly string[],
    hidden: ReadonlySet<string>,
    size: (id: string) => number,
    from: number,
    to: number,
  ): Line[] => {
    const out: Line[] = [];
    for (let at = Math.max(0, from); at <= Math.min(to, ids.length - 1); at++)
      if (!hidden.has(ids[at]!)) out.push({ at, px: size(ids[at]!) });
    return out;
  };
  const rowsIn = (from: number, to: number) =>
    linesOf(layout.rows, ix.hiddenRows, heightOf, from, to);
  const colsIn = (from: number, to: number) =>
    linesOf(layout.cols, ix.hiddenCols, (id) => colWidth(layout, id), from, to);
  const frozenRows = resolved.repeatRows ? (layout.frozenRows ?? 0) : 0;
  const frozenCols = resolved.repeatCols ? (layout.frozenCols ?? 0) : 0;
  const repeatRows = rowsIn(0, frozenRows - 1);
  const repeatCols = colsIn(0, frozenCols - 1);
  const bodyRows = rowsIn(Math.max(area.r1, frozenRows), area.r2);
  const bodyCols = colsIn(Math.max(area.c1, frozenCols), area.c2);
  const geometry = pageGeometry(resolved);
  const room = {
    width: Math.max(1, geometry.width - geometry.margins.l - geometry.margins.r) * PX_PER_POINT,
    height: Math.max(1, geometry.height - geometry.margins.t - geometry.margins.b) * PX_PER_POINT,
  };
  const scale = scaleOf(resolved, room, {
    width: sum(repeatCols) + sum(bodyCols),
    height: sum(repeatRows) + sum(bodyRows),
  });
  const colBands = bands(bodyCols, room.width / scale - sum(repeatCols));
  const rowBands = bands(bodyRows, room.height / scale - sum(repeatRows));
  const across = Math.max(1, colBands.length);
  const down = Math.max(1, rowBands.length);
  const pageCount = across * down;
  if (pageCount > (opts.budget ?? SHEET_PRINT_PAGES_MAX))
    return { sheetId, scale, pageCount, pages: [] };
  const at = (lines: readonly Line[]) => lines.map((line) => line.at);
  const page = (rows: readonly Line[], cols: readonly Line[]): PrintPage => ({
    sheetId,
    rows: at(rows),
    cols: at(cols),
    repeatRows: at(repeatRows),
    repeatCols: at(repeatCols),
  });
  const rowsAt = (i: number) => rowBands[i] ?? [];
  const colsAt = (i: number) => colBands[i] ?? [];
  const pages: PrintPage[] = [];
  if (resolved.order === 'down') {
    for (let c = 0; c < across; c++)
      for (let r = 0; r < down; r++) pages.push(page(rowsAt(r), colsAt(c)));
  } else {
    for (let r = 0; r < down; r++)
      for (let c = 0; c < across; c++) pages.push(page(rowsAt(r), colsAt(c)));
  }
  return { sheetId, scale, pageCount, pages };
}
