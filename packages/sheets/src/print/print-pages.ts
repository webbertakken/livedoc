// A sheet split into printed pages (docs/specs/029-sheets/files-and-print.md "Print", D595): its cells from A1 to the
// last filled one, or a range, in rows and columns not hidden, scaled as the settings ask, then cut into whole
// columns across a page's width and whole rows down its height; the frozen rows and columns repeated on every page
// where the settings say. Each page names the row and column positions it shows; with Show Notes, the notes of the
// cells it covers, row by row (D599). Pure.
import { colWidth, layoutIndex } from '../layout';
import { rowHeights } from '../row-fit';
import { sheetContentExtent } from '../engine/render';
import type { Workbook } from '../engine/workbook';
import { splitCellKey } from '../sheet';
import { pageGeometry, type PrintBreaks, type ResolvedPrint } from './print-settings';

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
  /** Its row and column band, 0 the first: the repeated rows and columns carry objects only on the first (D701). */
  readonly band: { readonly r: number; readonly c: number };
};

/** A note a print lists: its cell's positions and its words. */
export type PrintNote = { readonly r: number; readonly c: number; readonly text: string };

/**
 * A sheet's pages, the scale its cells print at, and how many pages it makes (none listed past `budget`); and the
 * bands its lines fall in, each the positions of one page's rows (or columns), the repeated ones aside.
 */
export type SheetPrintLayout = {
  readonly sheetId: string;
  readonly scale: number;
  readonly pageCount: number;
  readonly pages: readonly PrintPage[];
  readonly bands: { readonly rows: readonly number[][]; readonly cols: readonly number[][] };
  /** The notes its pages list after them, row by row; none without Show Notes. */
  readonly notes: readonly PrintNote[];
};

/** A line's position and its size in px. */
type Line = { readonly at: number; readonly px: number };

const at = (lines: readonly Line[]) => lines.map((line) => line.at);
const sum = (lines: readonly Line[]) => lines.reduce((total, line) => total + line.px, 0);

// Whole lines into bands of at most `room` px, each band at least one line (D595), a new one at each line `starts`
// names or at the first shown after it (D598).
function bands(lines: readonly Line[], room: number, starts: ReadonlySet<number>): Line[][] {
  const out: Line[][] = [];
  let band: Line[] = [];
  let used = 0;
  let last = -1;
  for (const line of lines) {
    let starting = false;
    for (let at = last + 1; at <= line.at && !starting; at++) starting = starts.has(at);
    last = line.at;
    if (band.length && (starting || used + line.px > room + 1e-6)) {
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
  opts: {
    readonly area?: PrintArea;
    readonly font?: string;
    readonly budget?: number;
    /** The custom page breaks, the sheet's own when absent. */
    readonly breaks?: PrintBreaks;
  } = {},
): SheetPrintLayout | null {
  const sheet = wb.sheet(sheetId);
  if (!sheet) return null;
  const { layout } = sheet;
  const ix = layoutIndex(layout);
  const heightOf = rowHeights(wb, sheetId, opts.font);
  const extent = sheetContentExtent(wb, sheetId);
  const reach = sheetObjectsReach(wb, sheetId, opts.font);
  const last =
    extent || reach
      ? {
          r: Math.max(extent?.lastRow ?? 0, reach?.lastRow ?? 0),
          c: Math.max(extent?.lastCol ?? 0, reach?.lastCol ?? 0),
        }
      : null;
  const area = opts.area ?? (last ? { r1: 0, c1: 0, r2: last.r, c2: last.c } : null);
  const empty: PrintPage = {
    sheetId,
    rows: [],
    cols: [],
    repeatRows: [],
    repeatCols: [],
    band: { r: 0, c: 0 },
  };
  if (!area)
    return {
      sheetId,
      scale: 1,
      pageCount: 1,
      pages: [empty],
      bands: { rows: [], cols: [] },
      notes: [],
    };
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
  const breaks = opts.breaks ?? layout.print?.breaks;
  const startsOf = (ids: readonly string[], broken: readonly string[] | undefined) => {
    const at = new Map(ids.map((id, p) => [id, p]));
    return new Set((broken ?? []).flatMap((id) => (at.has(id) ? [at.get(id)!] : [])));
  };
  const colBands = bands(
    bodyCols,
    room.width / scale - sum(repeatCols),
    startsOf(layout.cols, breaks?.cols),
  );
  const rowBands = bands(
    bodyRows,
    room.height / scale - sum(repeatRows),
    startsOf(layout.rows, breaks?.rows),
  );
  const bandsAt = { rows: rowBands.map(at), cols: colBands.map(at) };
  const notes = resolved.notes
    ? notesIn(
        sheet.cells,
        layout,
        new Set([...repeatRows, ...bodyRows].map((line) => line.at)),
        new Set([...repeatCols, ...bodyCols].map((line) => line.at)),
      )
    : [];
  const across = Math.max(1, colBands.length);
  const down = Math.max(1, rowBands.length);
  const pageCount = across * down;
  if (pageCount > (opts.budget ?? SHEET_PRINT_PAGES_MAX))
    return { sheetId, scale, pageCount, pages: [], bands: bandsAt, notes };
  const page = (r: number, c: number): PrintPage => ({
    sheetId,
    rows: at(rowBands[r] ?? []),
    cols: at(colBands[c] ?? []),
    repeatRows: at(repeatRows),
    repeatCols: at(repeatCols),
    band: { r, c },
  });
  const pages: PrintPage[] = [];
  if (resolved.order === 'down') {
    for (let c = 0; c < across; c++) for (let r = 0; r < down; r++) pages.push(page(r, c));
  } else {
    for (let r = 0; r < down; r++) for (let c = 0; c < across; c++) pages.push(page(r, c));
  }
  return { sheetId, scale, pageCount, pages, bands: bandsAt, notes };
}

/**
 * The last row and column positions a chart or an image over cells covers: the line its far corner falls in, from its
 * anchor and offset, hidden lines taking none (D701); null without one.
 */
export function sheetObjectsReach(
  wb: Workbook,
  sheetId: string,
  font?: string,
): { lastRow: number; lastCol: number } | null {
  const sheet = wb.sheet(sheetId);
  const objects = (sheet?.layout.objects ?? []).filter(
    (object) => object.kind === 'chart' || object.kind === 'image',
  );
  if (!sheet || !objects.length) return null;
  const { layout } = sheet;
  const ix = layoutIndex(layout);
  const heightOf = rowHeights(wb, sheetId, font);
  // The line `far` px on from the start of the line at `from` falls in: the last when it runs past the sheet.
  const lineAt = (
    ids: readonly string[],
    hidden: ReadonlySet<string>,
    size: (id: string) => number,
    from: number,
    far: number,
  ) => {
    let left = far;
    for (let at = from; at < ids.length; at++) {
      if (hidden.has(ids[at]!)) continue;
      const px = size(ids[at]!);
      if (left <= px) return at;
      left -= px;
    }
    return ids.length - 1;
  };
  let lastRow = -1;
  let lastCol = -1;
  for (const object of objects) {
    if (object.kind !== 'chart' && object.kind !== 'image') continue;
    const r = ix.rowPos.get(object.at.r);
    const c = ix.colPos.get(object.at.c);
    if (r === undefined || c === undefined) continue;
    lastRow = Math.max(
      lastRow,
      lineAt(layout.rows, ix.hiddenRows, heightOf, r, object.at.dy + object.height),
    );
    lastCol = Math.max(
      lastCol,
      lineAt(
        layout.cols,
        ix.hiddenCols,
        (id) => colWidth(layout, id),
        c,
        object.at.dx + object.width,
      ),
    );
  }
  return lastRow < 0 || lastCol < 0 ? null : { lastRow, lastCol };
}

// The notes of the cells in printed rows and columns, row by row, a note of only white space left out.
function notesIn(
  cells: Iterable<[string, { readonly note?: string }]>,
  layout: { readonly rows: readonly string[]; readonly cols: readonly string[] },
  rows: ReadonlySet<number>,
  cols: ReadonlySet<number>,
): PrintNote[] {
  const rowAt = new Map(layout.rows.map((id, p) => [id, p]));
  const colAt = new Map(layout.cols.map((id, p) => [id, p]));
  const out: PrintNote[] = [];
  for (const [key, cell] of cells) {
    if (!cell.note?.trim()) continue;
    const ids = splitCellKey(key);
    const r = rowAt.get(ids.r);
    const c = colAt.get(ids.c);
    if (r !== undefined && c !== undefined && rows.has(r) && cols.has(c))
      out.push({ r, c, text: cell.note });
  }
  return out.sort((a, b) => a.r - b.r || a.c - b.c);
}
