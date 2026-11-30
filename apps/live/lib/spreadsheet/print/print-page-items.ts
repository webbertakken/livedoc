// A printed page's drawing (docs/specs/029-sheets/files-and-print.md "Print", D595): the page's cells as the grid
// draws them (fills, gridlines, text as shown in its font, colour and alignment, merged cells, borders), placed in
// the printable area by the settings' alignment at the print's scale, with the header and footer in the margins; as
// the items LiveDoc's one PDF writer takes, and the print settings view previews. Text is measured by `measure`, the
// browser's in the app. Pure.
import { DocumentFonts } from '@livedoc/document';
import {
  colWidth,
  fillPrintFields,
  pageGeometry,
  PX_PER_POINT,
  renderWindow,
  rowHeights,
  type PrintPage,
  type ResolvedPrint,
  type SheetRenderModel,
  type Workbook,
} from '@livedoc/sheets';
import type {
  LaidOutFace,
  LaidOutItem,
  LaidOutPage,
  LaidOutText,
} from '@livedoc/pdf-documents/laid-out';
import { printFaceOf } from '@/lib/text-document/print/print-faces';
import { sheetFontStack } from '@/lib/spreadsheet/spreadsheet-fonts';

/** How wide `text` draws in px, in a CSS font stack at a px size. */
export type PrintMeasure = (
  text: string,
  font: {
    readonly stack: string;
    readonly px: number;
    readonly bold: boolean;
    readonly italic: boolean;
  },
) => number;

/** What a page's header and footer fields read, the page number aside. */
export type PrintFieldValues = {
  readonly title: string;
  readonly sheet: string;
  readonly date: string;
  readonly time: string;
};

/** Gridlines as the grid draws them, thin. */
export const PRINT_GRID_COLOUR = '#d1d5db';
export const PRINT_GRID_PT = 0.5;
/** The header's and footer's words, in points. */
export const PRINT_BAND_PT = 9;
const INK = '#000000';
const LINK_INK = '#1a73e8';
const ERROR_INK = '#dc2626';
// As the grid and its images place a cell's text (svg-render-plan-sheet.ts): its padding and line height.
const CELL_PAD = 4;
const LINE_HEIGHT_EM = 1.3;
const SAFE_LINK = /^(https?:|mailto:)/i;

type Cell = SheetRenderModel['cells'][number];
type Border = NonNullable<NonNullable<Cell['borders']>['t']>;

/** The items and the faces they name; faces are listed once each by id. */
export type DrawnPage = { readonly page: LaidOutPage; readonly faces: readonly LaidOutFace[] };

/** One block of the page: a rectangle of the sheet's positions, at an offset in sheet px from the block's corner. */
type Region = {
  readonly rows: readonly number[];
  readonly cols: readonly number[];
  x: number;
  y: number;
};

export function printPageItems(input: {
  readonly wb: Workbook;
  readonly page: PrintPage;
  readonly resolved: ResolvedPrint;
  readonly scale: number;
  /** The spreadsheet's font, its theme's: what a cell with none of its own is measured and drawn in. */
  readonly font: string;
  readonly number: number;
  readonly count: number;
  readonly fields: PrintFieldValues;
  readonly measure: PrintMeasure;
}): DrawnPage {
  const { wb, page, resolved, scale, font, measure } = input;
  const geometry = pageGeometry(resolved);
  const { margins } = geometry;
  const items: LaidOutItem[] = [];
  const faces = new Map<string, LaidOutFace>();
  const faceOf = (stack: string, bold: boolean, italic: boolean) => {
    const face = printFaceOf(stack, bold ? 700 : 400, italic);
    faces.set(face.id, face);
    return face.id;
  };
  const sheet = wb.sheet(page.sheetId);
  if (sheet) {
    const { layout } = sheet;
    const heightOf = rowHeights(wb, page.sheetId, font);
    const widthOf = (at: number) => colWidth(layout, layout.cols[at]!);
    const tallOf = (at: number) => heightOf(layout.rows[at]!);
    const sumPx = (lines: readonly number[], size: (at: number) => number) =>
      lines.reduce((total, at) => total + size(at), 0);
    const repeatW = sumPx(page.repeatCols, widthOf);
    const repeatH = sumPx(page.repeatRows, tallOf);
    const blockW = (repeatW + sumPx(page.cols, widthOf)) * scale;
    const blockH = (repeatH + sumPx(page.rows, tallOf)) * scale;
    const roomW = (geometry.width - margins.l - margins.r) * PX_PER_POINT;
    const roomH = (geometry.height - margins.t - margins.b) * PX_PER_POINT;
    const slack = (room: number, block: number, at: 'l' | 't' | 'c' | 'm' | 'r' | 'b') =>
      at === 'c' || at === 'm'
        ? Math.max(0, room - block) / 2
        : at === 'r' || at === 'b'
          ? Math.max(0, room - block)
          : 0;
    // Sheet px to page points.
    const left = margins.l + slack(roomW, blockW, resolved.align.h) / PX_PER_POINT;
    const top = margins.t + slack(roomH, blockH, resolved.align.v) / PX_PER_POINT;
    const pt = (px: number) => (px * scale) / PX_PER_POINT;
    const regions: Region[] = [
      { rows: page.repeatRows, cols: page.repeatCols, x: 0, y: 0 },
      { rows: page.repeatRows, cols: page.cols, x: repeatW, y: 0 },
      { rows: page.rows, cols: page.repeatCols, x: 0, y: repeatH },
      { rows: page.rows, cols: page.cols, x: repeatW, y: repeatH },
    ].filter((region) => region.rows.length && region.cols.length);
    const fills: LaidOutItem[] = [];
    const grid: LaidOutItem[] = [];
    const words: LaidOutItem[] = [];
    const lines: LaidOutItem[] = [];
    for (const region of regions) {
      const model = renderWindow(
        wb,
        page.sheetId,
        { width: sumPx(region.cols, widthOf), height: sumPx(region.rows, tallOf) },
        wb.locale,
        font,
        { r: region.rows[0]!, c: region.cols[0]! },
      );
      if (!model) continue;
      const xs = edges(model.colWidths.slice(0, region.cols.length), region.x);
      const ys = edges(model.rowHeights.slice(0, region.rows.length), region.y);
      const X = (px: number) => left + pt(px);
      const Y = (px: number) => top + pt(px);
      const box = (cell: Cell) => {
        const c2 = Math.min(cell.c + (cell.colSpan ?? 1), xs.length - 1);
        const r2 = Math.min(cell.r + (cell.rowSpan ?? 1), ys.length - 1);
        return {
          x: xs[cell.c]!,
          y: ys[cell.r]!,
          w: xs[c2]! - xs[cell.c]!,
          h: ys[r2]! - ys[cell.r]!,
        };
      };
      const shown = model.cells.filter((cell) => cell.r < ys.length - 1 && cell.c < xs.length - 1);
      if (resolved.grid)
        grid.push(
          ...gridLines(shown, xs, ys).map(([x1, y1, x2, y2]) => ({
            kind: 'line' as const,
            x1: X(x1),
            y1: Y(y1),
            x2: X(x2),
            y2: Y(y2),
            width: PRINT_GRID_PT,
            colour: PRINT_GRID_COLOUR,
          })),
        );
      // Each row's filled columns, for how far a cell's text may run over its empty neighbours.
      const filled = new Set(
        shown.filter((cell) => cell.text).map((cell) => `${cell.r},${cell.c}`),
      );
      for (const cell of shown) {
        const b = box(cell);
        if (cell.fill)
          fills.push({
            kind: 'box',
            x: X(b.x),
            y: Y(b.y),
            width: pt(b.w),
            height: pt(b.h),
            colour: cell.fill,
          });
        if (cell.text) {
          let room = b.w - CELL_PAD * 2;
          if ((cell.wrap ?? 'o') === 'o' && cell.align === 'l' && !cell.lines) {
            let c = cell.c + (cell.colSpan ?? 1);
            while (c < xs.length - 1 && !filled.has(`${cell.r},${c}`)) {
              room += xs[c + 1]! - xs[c]!;
              c++;
            }
          }
          const stack = sheetFontStack(cell.font) ?? DocumentFonts.stack(font);
          const px = cell.size ? Math.round((cell.size * 4) / 3) : 13;
          const style = { stack, px, bold: cell.bold === true, italic: cell.italic === true };
          const face = faceOf(stack, style.bold, style.italic);
          const colour = cell.error ? ERROR_INK : (cell.color ?? (cell.link ? LINK_INK : INK));
          const textLines =
            cell.lines && cell.lines.length > 1 ? cell.lines : [cell.text.split('\n')[0]!];
          const lineH = Math.round(px * LINE_HEIGHT_EM);
          const rise = (textLines.length - 1) * lineH;
          const base =
            cell.valign === 't'
              ? b.y + px + 2
              : cell.valign === 'm'
                ? b.y + b.h / 2 + px / 3 - rise / 2
                : b.y + b.h - 6 - rise;
          textLines.forEach((line, i) => {
            const text = fitted(line, Math.max(0, room), (s) => measure(s, style));
            if (!text) return;
            const width = measure(text, style);
            const x =
              cell.align === 'r'
                ? b.x + b.w - CELL_PAD - width
                : cell.align === 'c'
                  ? b.x + b.w / 2 - width / 2
                  : b.x + CELL_PAD;
            const baseline = base + i * lineH;
            const item: LaidOutText = {
              kind: 'text',
              x: X(x),
              baseline: Y(baseline),
              width: pt(width),
              text,
              face,
              size: pt(px),
              colour,
            };
            words.push(item);
            const rule = (dy: number) =>
              lines.push({
                kind: 'line',
                x1: X(x),
                y1: Y(baseline + dy),
                x2: X(x + width),
                y2: Y(baseline + dy),
                width: pt(1),
                colour,
              });
            if (cell.underline || cell.link) rule(2);
            if (cell.strike) rule(-px * 0.3);
            if (cell.link && SAFE_LINK.test(cell.link))
              lines.push({
                kind: 'link',
                x: X(x),
                y: Y(baseline - px),
                width: pt(width),
                height: pt(lineH),
                to: { uri: cell.link },
              });
          });
        }
        const edgesOf = cell.borders;
        const border = (
          x1: number,
          y1: number,
          x2: number,
          y2: number,
          line: Border | undefined,
        ) => {
          if (!line) return;
          const width = pt(line.w);
          const dash = line.s === 'dashed' || line.s === 'dotted' ? { dash: line.s } : {};
          if (line.s === 'double') {
            const [dx, dy] = y1 === y2 ? [0, 1] : [1, 0];
            for (const side of [-1, 1])
              lines.push({
                kind: 'line',
                x1: X(x1 + dx * side),
                y1: Y(y1 + dy * side),
                x2: X(x2 + dx * side),
                y2: Y(y2 + dy * side),
                width: pt(1),
                colour: line.c,
              });
            return;
          }
          lines.push({
            kind: 'line',
            x1: X(x1),
            y1: Y(y1),
            x2: X(x2),
            y2: Y(y2),
            width,
            colour: line.c,
            ...dash,
          });
        };
        border(b.x, b.y, b.x + b.w, b.y, edgesOf?.t);
        border(b.x, b.y + b.h, b.x + b.w, b.y + b.h, edgesOf?.b);
        border(b.x, b.y, b.x, b.y + b.h, edgesOf?.l);
        border(b.x + b.w, b.y, b.x + b.w, b.y + b.h, edgesOf?.r);
      }
    }
    items.push(...fills, ...grid, ...words, ...lines);
  }
  items.push(...bandItems(input, geometry, faceOf));
  return {
    page: { width: geometry.width, height: geometry.height, items },
    faces: [...faces.values()],
  };
}

// Running sums of `sizes` from `from`: each line's leading edge, then the last's trailing one.
function edges(sizes: readonly number[], from: number): number[] {
  const out = [from];
  for (const size of sizes) out.push(out.at(-1)! + size);
  return out;
}

/** The gridlines of a block, as segments in sheet px, none crossing a merged cell. */
export function gridLines(
  cells: readonly Pick<Cell, 'r' | 'c' | 'rowSpan' | 'colSpan'>[],
  xs: readonly number[],
  ys: readonly number[],
): [number, number, number, number][] {
  const rows = ys.length - 1;
  const cols = xs.length - 1;
  // The inner edges a merge covers: a vertical edge left of column c in row r, a horizontal one above row r.
  const noV = new Set<string>();
  const noH = new Set<string>();
  for (const cell of cells) {
    const r2 = Math.min(cell.r + (cell.rowSpan ?? 1), rows);
    const c2 = Math.min(cell.c + (cell.colSpan ?? 1), cols);
    for (let r = cell.r; r < r2; r++) for (let c = cell.c + 1; c < c2; c++) noV.add(`${r},${c}`);
    for (let r = cell.r + 1; r < r2; r++) for (let c = cell.c; c < c2; c++) noH.add(`${r},${c}`);
  }
  const out: [number, number, number, number][] = [];
  for (let c = 0; c <= cols; c++) {
    let from: number | null = null;
    for (let r = 0; r <= rows; r++) {
      const drawn = r < rows && !noV.has(`${r},${c}`);
      if (drawn && from === null) from = r;
      if (!drawn && from !== null) {
        out.push([xs[c]!, ys[from]!, xs[c]!, ys[r]!]);
        from = null;
      }
    }
  }
  for (let r = 0; r <= rows; r++) {
    let from: number | null = null;
    for (let c = 0; c <= cols; c++) {
      const drawn = c < cols && !noH.has(`${r},${c}`);
      if (drawn && from === null) from = c;
      if (!drawn && from !== null) {
        out.push([xs[from]!, ys[r]!, xs[c]!, ys[r]!]);
        from = null;
      }
    }
  }
  return out;
}

/** `text`, cut at the end to what fits in `room` px; a cell's text never runs past it on paper. */
export function fitted(text: string, room: number, width: (text: string) => number): string {
  if (width(text) <= room) return text;
  const chars = [...text];
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (width(chars.slice(0, mid).join('')) <= room) lo = mid;
    else hi = mid - 1;
  }
  return chars.slice(0, lo).join('');
}

// The header's and footer's words, each place in the middle of its margin.
function bandItems(
  input: Parameters<typeof printPageItems>[0],
  geometry: ReturnType<typeof pageGeometry>,
  faceOf: (stack: string, bold: boolean, italic: boolean) => string,
): LaidOutText[] {
  const { resolved, measure, number, count, fields, font } = input;
  const { width, height, margins } = geometry;
  const stack = DocumentFonts.stack(font);
  const px = PRINT_BAND_PT * PX_PER_POINT;
  const style = { stack, px, bold: false, italic: false };
  const out: LaidOutText[] = [];
  const place = (words: string | undefined, where: 'l' | 'c' | 'r', baseline: number) => {
    if (!words) return;
    const text = fillPrintFields(words, { ...fields, page: number, pages: count });
    if (!text.trim()) return;
    const w = measure(text, style) / PX_PER_POINT;
    const x = where === 'l' ? margins.l : where === 'c' ? width / 2 - w / 2 : width - margins.r - w;
    out.push({
      kind: 'text',
      x,
      baseline,
      width: w,
      text,
      face: faceOf(stack, false, false),
      size: PRINT_BAND_PT,
      colour: INK,
    });
  };
  const headBase = margins.t / 2 + PRINT_BAND_PT / 3;
  const footBase = height - margins.b / 2 + PRINT_BAND_PT / 3;
  for (const where of ['l', 'c', 'r'] as const) {
    place(resolved.head[where], where, headBase);
    place(resolved.foot[where], where, footBase);
  }
  return out;
}
