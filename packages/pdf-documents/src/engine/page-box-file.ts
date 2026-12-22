// A page's boxes as the writer reads them (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and
// resizing"): each `[left, bottom, right, top]`, its corners in order whichever way round the file names them, the sheet
// and the crop box taken from the pages above where the page does not say. The writer's own reading answers a box's
// right and top as its width and height, so every box of a page is read here.
import { PdfArray, PdfNumber, PdfRef, type PDF, type PdfDict, type PdfObject } from '@libpdf/core';
import type { Box } from '../mark';
import { inherited } from './inherited';

/** The sheet of a page whose file names none: US Letter, as every reader takes it. */
const LETTER: Box = [0, 0, 612, 792];

/** The box an array names; null where it names none. */
export function boxOf(pdf: PDF, value: PdfObject | undefined): Box | null {
  const list = value instanceof PdfRef ? pdf.getObject(value) : value;
  if (!(list instanceof PdfArray) || list.length !== 4) return null;
  const sides = list.toArray().map((each) => {
    const side = each instanceof PdfRef ? pdf.getObject(each) : each;
    return side instanceof PdfNumber ? side.value : Number.NaN;
  });
  if (!sides.every(Number.isFinite)) return null;
  const [a, b, c, d] = sides as [number, number, number, number];
  return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
}

/** The part of a box within another; no box where they do not meet. */
export const boxWithin = (box: Box, around: Box): Box | null => {
  const cut: Box = [
    Math.max(box[0], around[0]),
    Math.max(box[1], around[1]),
    Math.min(box[2], around[2]),
    Math.min(box[3], around[3]),
  ];
  return cut[0] < cut[2] && cut[1] < cut[3] ? cut : null;
};

/** A page's sheet. */
export const sheetOf = (pdf: PDF, page: PdfDict): Box =>
  boxOf(pdf, inherited(pdf, page, 'MediaBox')) ?? LETTER;

/** The box a page is shown within: its crop box cut to its sheet, its sheet where it has none that meets it. */
export function shownBoxOf(pdf: PDF, page: PdfDict): Box {
  const sheet = sheetOf(pdf, page);
  const crop = boxOf(pdf, inherited(pdf, page, 'CropBox'));
  return (crop && boxWithin(crop, sheet)) ?? sheet;
}
