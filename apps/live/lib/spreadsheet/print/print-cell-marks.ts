// What a printed cell draws besides its text (docs/specs/029-sheets/files-and-print.md "Print"): its sparkline, its
// dropdown chip or arrow, and the picture it holds, as the sheet's image draws them (svg-render-plan-sheet.ts), on the
// light paper. Sheet px in, page points out through the page's own mapping. Pure.
import {
  normaliseHex,
  planPalette,
  SHEET_CHEVRON_FROM_RIGHT,
  SHEET_CHEVRON_WIDTH,
  sheetChevronPoints,
  sheetChipPlace,
  type SheetRenderModel,
} from '@livedoc/document';
import { SPARK_ACCENT, SPARK_MUTED, sparkPathPoints } from '@livedoc/sheets';
import type { LaidOutItem } from '@livedoc/pdf-documents/laid-out';
import type { PrintObject } from './print-objects';

type Cell = SheetRenderModel['cells'][number];

/** A cell's box in sheet px. */
type CellBox = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };

/** Sheet px on the page: an x, a y, and a length in points. */
export type PageMapping = {
  readonly X: (px: number) => number;
  readonly Y: (px: number) => number;
  readonly pt: (px: number) => number;
};

/** Where a cell's text goes instead of its own place: a chip's start, its room and ink; or room kept for an arrow. */
export type CellTextPlace =
  | { readonly kind: 'chip'; readonly x: number; readonly room: number; readonly colour?: string }
  | { readonly kind: 'arrow'; readonly rightInset: number };

// The light paper's ink for a sparkline's tokens, a chip with no colour of its own, and a dropdown arrow.
const PAPER = planPalette('light');
// The room a cell's arrow keeps at its right, as the sheet's image keeps it.
const ARROW_ROOM = 16;
// The gridline a picture leaves showing at its cell's right and bottom, as the grid draws one.
const GRID_LINE = 1;
const FALLBACK_INK = '#000000';

const hex = (colour: string) => normaliseHex(colour) ?? FALLBACK_INK;
const sparkPaint = (token: string) =>
  hex(token === SPARK_ACCENT ? PAPER.focus : token === SPARK_MUTED ? PAPER.muted : token);

export function cellMarks(
  cell: Cell,
  b: CellBox,
  at: PageMapping,
  ink: string,
): { items: LaidOutItem[]; picture: PrintObject | null; text: CellTextPlace | null } {
  const { X, Y, pt } = at;
  const items: LaidOutItem[] = [];
  for (const shape of cell.spark ?? []) {
    if (shape.k === 'rect')
      items.push({
        kind: 'box',
        x: X(b.x + shape.x),
        y: Y(b.y + shape.y),
        width: pt(shape.w),
        height: pt(shape.h),
        colour: sparkPaint(shape.paint),
        ...(shape.opacity === undefined ? {} : { opacity: shape.opacity }),
      });
    else
      items.push({
        kind: 'path',
        points: sparkPathPoints(shape).map(([x, y]) => [X(b.x + x), Y(b.y + y)] as const),
        width: pt(shape.width),
        colour: sparkPaint(shape.paint),
      });
  }
  const chevron = (cx: number, cy: number, colour: string) =>
    items.push({
      kind: 'path',
      points: sheetChevronPoints(cx, cy).map(([x, y]) => [X(x), Y(y)] as const),
      width: pt(SHEET_CHEVRON_WIDTH),
      colour: hex(colour),
    });
  let text: CellTextPlace | null = null;
  if (cell.chip && cell.text) {
    const chip = sheetChipPlace({ ...cell, chip: cell.chip }, b, PAPER.column);
    items.push({
      kind: 'box',
      x: X(chip.x),
      y: Y(chip.y),
      width: pt(chip.w),
      height: pt(chip.h),
      colour: hex(chip.fill),
      radius: pt(chip.h / 2),
    });
    chevron(chip.chevron.cx, chip.chevron.cy, chip.ink ?? ink);
    text = {
      kind: 'chip',
      x: chip.textX,
      room: Math.max(0, chip.chevron.cx - SHEET_CHEVRON_FROM_RIGHT / 2 - chip.textX),
      ...(chip.ink ? { colour: chip.ink } : {}),
    };
  } else if (cell.arrow) {
    chevron(b.x + b.w - SHEET_CHEVRON_FROM_RIGHT, b.y + b.h / 2, PAPER.muted);
    text = { kind: 'arrow', rightInset: ARROW_ROOM };
  }
  const box = {
    x: X(b.x),
    y: Y(b.y),
    width: pt(Math.max(0, b.w - GRID_LINE)),
    height: pt(Math.max(0, b.h - GRID_LINE)),
  };
  const picture: PrintObject | null = cell.picture
    ? {
        id: `cell-picture-${cell.r}-${cell.c}`,
        draw: { kind: 'image', imageId: cell.picture.id, fit: 'contain' },
        box,
        clip: box,
      }
    : null;
  return { items, picture, text };
}
