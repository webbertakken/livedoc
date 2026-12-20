// Picture and page watermarks drawn into a page (docs/specs/035-pdf-documents/document-tools.md "A watermark", "A
// watermark in the file"): each drawn from a sheet, one form of the open file made once from its picture or page and
// its opacity, however many pages it stands on. A sheet is made on a page of a scratch file of its own size: a picture
// drawn across it, or the other PDF's page as its file shows it (its crop box, turned as it is, its content only), at
// the watermark's opacity; that page is then made a form of the open file, and the scratch file let go of. Each page it
// stands on draws the form, placed by watermark-sheet.ts, in the watermark's marked content.
import { StampPictureBytes } from '../custom-stamp';
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';
import { WatermarkSheet, type SheetSize, type SheetWatermark } from '../watermark-sheet';
import { marked, type HeldArtifact } from './drawn-text-edits';
import { newPicture } from './object-pictures';
import type { ReaderFile } from './reader-file';

/** A sheet made in the open file: its form, and its own size in points. */
export type Sheet = { readonly xobject: number; readonly size: SheetSize };

/** A picture or page watermark as a page draws it: its sheet, where it lands, its marked content, and how. */
export type HeldSheet = {
  readonly sheet: Sheet;
  readonly matrix: PageMatrix;
  readonly artifact: HeldArtifact;
  readonly behind?: true;
  /** Shown only on screen or only when printing: drawn for that alone. */
  readonly only?: 'screen' | 'print';
};

/** Why a sheet was not made, logged as `watermark-source-refused`. */
export type SheetRefusal = 'unreadable' | 'no-page';

/** The bytes as a PDF loaded into the reader, with what to let go of; null where it does not open. */
function loaded(file: ReaderFile, bytes: Uint8Array): { doc: number; close: () => void } | null {
  const { p } = file;
  const memory = file.alloc(bytes.length);
  file.heap.set(bytes, memory);
  const doc = p.FPDF_LoadMemDocument(memory, bytes.length, '');
  if (!doc) {
    file.free(memory);
    return null;
  }
  return {
    doc,
    close: () => {
      p.FPDF_CloseDocument(doc);
      file.free(memory);
    },
  };
}

/** A page's box, read by `get`, its corners in order; null where it names none. */
function boxOf(
  file: ReaderFile,
  page: number,
  get: (page: number, l: number, b: number, r: number, t: number) => boolean,
): Box | null {
  const sides = file.alloc(16);
  try {
    if (!get(page, sides, sides + 4, sides + 8, sides + 12)) return null;
    const at = (n: number) => file.runtime.getValue(sides + n * 4, 'float');
    const [l, b, r, t] = [at(0), at(1), at(2), at(3)];
    return [Math.min(l, r), Math.min(b, t), Math.max(l, r), Math.max(b, t)];
  } finally {
    file.free(sides);
  }
}

/**
 * The matrix showing a page's crop box `box` turned by `quarter` clockwise quarters, its lower left corner at the
 * origin: the page as its file shows it.
 */
export function shownMatrix([left, bottom, right, top]: Box, quarter: number): PageMatrix {
  switch (((quarter % 4) + 4) % 4) {
    case 1:
      return [0, -1, 1, 0, -bottom, right];
    case 2:
      return [-1, 0, 0, -1, right, top];
    case 3:
      return [0, 1, -1, 0, top, -left];
    default:
      return [1, 0, 0, 1, -left, -bottom];
  }
}

/** Sets an object's matrix. */
function setMatrix(file: ReaderFile, object: number, matrix: PageMatrix): void {
  const at = file.alloc(24);
  try {
    const floats = new DataView(file.heap.buffer, at, 24);
    matrix.forEach((value, n) => floats.setFloat32(n * 4, value, true));
    file.p.FPDFPageObj_SetMatrix(object, at);
  } finally {
    file.free(at);
  }
}

/** Draws the source onto the scratch file's one page, made its size: its size, or why it is not drawn. */
function drawSource(
  file: ReaderFile,
  scratch: number,
  set: SheetWatermark,
  bytes: Uint8Array,
): SheetSize | SheetRefusal {
  const { p } = file;
  const alpha = Math.round((set.opacity / 100) * 255);
  if ('picture' in set) {
    if (!StampPictureBytes.fit(set.picture.type, bytes)) return 'unreadable';
    const size = WatermarkSheet.pictureSize(set.picture);
    const page = p.FPDFPage_New(scratch, 0, size.width, size.height);
    if (!page) return 'unreadable';
    try {
      const box: Box = [0, 0, size.width, size.height];
      const picture = newPicture(file, page, box, set.picture, bytes, scratch);
      if (!picture) return 'unreadable';
      if (alpha < 255) p.FPDFPageObj_SetFillColor(picture, 0, 0, 0, alpha);
      p.FPDFPage_InsertObject(page, picture);
      return p.FPDFPage_GenerateContent(page) ? size : 'unreadable';
    } finally {
      p.FPDF_ClosePage(page);
    }
  }
  const source = loaded(file, bytes);
  if (!source) return 'unreadable';
  try {
    if (set.index >= p.FPDF_GetPageCount(source.doc)) return 'no-page';
    const own = p.FPDF_LoadPage(source.doc, set.index);
    if (!own) return 'no-page';
    let box: Box | null;
    let quarter: number;
    try {
      box = boxOf(file, own, p.FPDFPage_GetCropBox) ?? boxOf(file, own, p.FPDFPage_GetMediaBox);
      quarter = p.FPDFPage_GetRotation(own);
    } finally {
      p.FPDF_ClosePage(own);
    }
    if (!box || box[2] <= box[0] || box[3] <= box[1]) return 'unreadable';
    const sideways = quarter % 2 === 1;
    const width = box[2] - box[0];
    const height = box[3] - box[1];
    const size = sideways ? { width: height, height: width } : { width, height };
    const page = p.FPDFPage_New(scratch, 0, size.width, size.height);
    if (!page) return 'unreadable';
    const xobject = p.FPDF_NewXObjectFromPage(scratch, source.doc, set.index);
    try {
      const form = xobject ? p.FPDF_NewFormObjectFromXObject(xobject) : 0;
      if (!form) return 'unreadable';
      setMatrix(file, form, shownMatrix(box, quarter));
      if (alpha < 255) p.FPDFPageObj_SetFillColor(form, 0, 0, 0, alpha);
      p.FPDFPage_InsertObject(page, form);
      return p.FPDFPage_GenerateContent(page) ? size : 'unreadable';
    } finally {
      if (xobject) p.FPDF_CloseXObject(xobject);
      p.FPDF_ClosePage(page);
    }
  } finally {
    source.close();
  }
}

/**
 * The sheet a picture or page watermark is drawn from, made once in the open file and kept while it is open; null
 * where its file was not handed in (counted in `sourcesMissing`) or could not be drawn, said once until the
 * watermarks are shown again.
 */
export function sheetOf(file: ReaderFile, set: SheetWatermark): Sheet | null {
  const key = WatermarkSheet.keyOf(set);
  if (file.watermarkSheets.has(key)) return file.watermarkSheets.get(key) ?? null;
  const bytes = file.headerFooters?.sources.get('picture' in set ? set.picture.key : set.file);
  if (!bytes) {
    file.sourcesMissing += 1;
    file.watermarkSheets.set(key, null);
    return null;
  }
  const { p } = file;
  const scratch = p.FPDF_CreateNewDocument();
  let made: Sheet | null = null;
  try {
    const drawn = scratch ? drawSource(file, scratch, set, bytes) : 'unreadable';
    if (typeof drawn === 'string') file.sheetsRefused.push(drawn);
    else {
      const xobject = p.FPDF_NewXObjectFromPage(file.doc, scratch, 0);
      made = xobject ? { xobject, size: drawn } : null;
      if (!xobject) file.sheetsRefused.push('unreadable');
    }
  } finally {
    if (scratch) p.FPDF_CloseDocument(scratch);
  }
  file.watermarkSheets.set(key, made);
  return made;
}

/**
 * Draws a held sheet into the loaded page `page`, in its marked content: in front, above what is there, or behind,
 * from `behindFrom` on. Answers where the next drawn behind goes.
 */
export function drawSheet(
  file: ReaderFile,
  page: number,
  held: HeldSheet,
  behindFrom: number,
): number {
  const { p } = file;
  const form = p.FPDF_NewFormObjectFromXObject(held.sheet.xobject);
  if (!form) return behindFrom;
  setMatrix(file, form, held.matrix);
  marked(file, form, held.artifact);
  if (!held.behind) {
    p.FPDFPage_InsertObject(page, form);
    return behindFrom;
  }
  return p.FPDFPage_InsertObjectAtIndex(page, form, behindFrom) ? behindFrom + 1 : behindFrom;
}
