// Print settings as a file says them, brought to the nearest the model holds (docs/specs/029-sheets/standard-mapping.md
// "Print settings in the file", D597): each answer says whether it had to move. Format-free and pure.
import {
  PAPER_POINTS,
  PAPER_SIZES,
  PRINT_FIELD_MAX_CHARS,
  PRINT_MARGIN_MAX_IN,
  PRINT_MARGINS_IN,
  PRINT_PERCENT_MAX,
  PRINT_PERCENT_MIN,
  type PaperSize,
  type PrintBand,
  type PrintMargins,
  type PrintScale,
} from './print-settings';

/** How near a file's page must be to a paper's width and height, in points, to be that paper. */
export const PAPER_MATCH_PT = 2;

export type Nearest<T> = { readonly value: T; readonly nearest: boolean };

/** The paper of a page `width` by `height` points, either way round, and whether it lies on its side; null for none. */
export function paperOfPoints(
  width: number,
  height: number,
): { readonly paper: PaperSize; readonly landscape: boolean } | null {
  const near = (a: number, b: number) => Math.abs(a - b) <= PAPER_MATCH_PT;
  for (const paper of PAPER_SIZES) {
    const size = PAPER_POINTS[paper];
    if (near(width, size.width) && near(height, size.height)) return { paper, landscape: false };
    if (near(width, size.height) && near(height, size.width)) return { paper, landscape: true };
  }
  return null;
}

/** A fit to `wide` pages by `tall` (0 for any number): Fit to Width 1 by 0, Height 0 by 1, Page 1 by 1. */
export function fitOfPages(wide: number, tall: number): Nearest<PrintScale> {
  if (wide === 1 && tall === 0) return { value: 'width', nearest: false };
  if (wide === 0 && tall === 1) return { value: 'height', nearest: false };
  if (wide === 1 && tall === 1) return { value: 'page', nearest: false };
  return { value: tall === 0 ? 'width' : wide === 0 ? 'height' : 'page', nearest: true };
}

/** A scale of `percent`: 100 is Normal, any other a Custom Number within its bounds, whole. */
export function scaleOfPercent(percent: number): Nearest<PrintScale> {
  if (!Number.isFinite(percent)) return { value: 'normal', nearest: true };
  const whole = Math.round(Math.min(PRINT_PERCENT_MAX, Math.max(PRINT_PERCENT_MIN, percent)));
  return {
    value: whole === 100 ? 'normal' : { percent: whole },
    nearest: whole !== percent,
  };
}

const SIDES = ['t', 'r', 'b', 'l'] as const;
// Margins compare to a thousandth of an inch, as files round them.
const same = (a: number, b: number) => Math.abs(a - b) < 0.0005;

/** Margins in inches, each within its bounds; a named set when they are one. */
export function marginsOfInches(inches: {
  readonly t: number;
  readonly r: number;
  readonly b: number;
  readonly l: number;
}): Nearest<PrintMargins> {
  let nearest = false;
  const sides = { t: 0, r: 0, b: 0, l: 0 };
  for (const side of SIDES) {
    const n = inches[side];
    const bounded = Number.isFinite(n) ? Math.min(PRINT_MARGIN_MAX_IN, Math.max(0, n)) : 0;
    if (bounded !== n) nearest = true;
    sides[side] = bounded;
  }
  for (const name of ['normal', 'narrow', 'wide'] as const)
    if (SIDES.every((side) => same(sides[side], PRINT_MARGINS_IN[name][side])))
      return { value: name, nearest };
  return { value: sides, nearest };
}

/** A header's or footer's places, each cut to the most a place holds. */
export function bandWithin(band: PrintBand): Nearest<PrintBand> {
  let nearest = false;
  const out: { l?: string; c?: string; r?: string } = {};
  for (const place of ['l', 'c', 'r'] as const) {
    const words = band[place];
    if (!words) continue;
    if (words.length > PRINT_FIELD_MAX_CHARS) nearest = true;
    out[place] = words.slice(0, PRINT_FIELD_MAX_CHARS);
  }
  return { value: out, nearest };
}
