// A printed page's header and footer (docs/specs/029-sheets/files-and-print.md "Headers and Footers"): each place's
// words with their fields filled in, in the middle of its margin, as LiveDoc's one PDF writer takes them. Pure.
import { DocumentFonts } from '@livedoc/document';
import {
  fillPrintFields,
  PX_PER_POINT,
  type pageGeometry,
  type ResolvedPrint,
} from '@livedoc/sheets';
import type { LaidOutText } from '@livedoc/pdf-documents/laid-out';
import type { PrintFieldValues, PrintMeasure } from './print-page-items';

/** The header's and footer's words, in points. */
export const PRINT_BAND_PT = 9;
/** What a print's words are drawn in where nothing says otherwise. */
export const PRINT_INK = '#000000';

/** What a page's header and footer read. */
export type PrintBandInput = {
  readonly resolved: ResolvedPrint;
  readonly measure: PrintMeasure;
  readonly number: number;
  readonly count: number;
  readonly fields: PrintFieldValues;
  readonly font: string;
};

// The header's and footer's words, each place in the middle of its margin.
export function bandItems(
  input: PrintBandInput,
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
      colour: PRINT_INK,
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
