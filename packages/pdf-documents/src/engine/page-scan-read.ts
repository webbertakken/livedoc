// A page judged as a scan (docs/specs/035-pdf-documents/scans.md "Knowing a scanned page"), read from its objects: the
// largest picture and the share of the page it covers, whether any text is drawn visibly, and whether the page has text
// at all. Pictures inside forms count as the page's own.
import { PDF_MAX_TREE_DEPTH, PDF_SCAN_PICTURE_SHARE } from '../limits';
import type { PageScan } from '../page-scan';
import type { ReaderFile } from './reader-file';

// FPDF_PAGEOBJ_TEXT, FPDF_PAGEOBJ_IMAGE and FPDF_PAGEOBJ_FORM; FPDF_TEXTRENDERMODE_INVISIBLE.
const OBJECT_TEXT = 1;
const OBJECT_IMAGE = 3;
const OBJECT_FORM = 5;
const TEXT_INVISIBLE = 3;
// FPDF_IMAGEOBJ_METADATA: width and height (uint32) first.
const METADATA_BYTES = 28;
const POINTS_AN_INCH = 72;
const SPACE = 0x20;
const MAX_CODE = 0x10ffff;

type Largest = { area: number; dpi: number };

/** The page's largest picture and whether it draws text visibly. */
function objectsOf(file: ReaderFile, page: number): { largest: Largest; visibleText: boolean } {
  const { p } = file;
  const meta = file.alloc(METADATA_BYTES);
  const bounds = file.alloc(16);
  const largest: Largest = { area: 0, dpi: 0 };
  let visibleText = false;
  const boxOf = (object: number): [number, number, number, number] => {
    file.heap.fill(0, bounds, bounds + 16);
    p.FPDFPageObj_GetBounds(object, bounds, bounds + 4, bounds + 8, bounds + 12);
    return [0, 4, 8, 12].map((at) => file.held(file.runtime.getValue(bounds + at, 'float'))) as [
      number,
      number,
      number,
      number,
    ];
  };
  // A picture inside a form is judged by the box of the page's own object it is drawn through: the reader gives an
  // object in a form its box in the form's space.
  const visit = (object: number, depth: number, box: [number, number, number, number] | null) => {
    const type = p.FPDFPageObj_GetType(object);
    if (type === OBJECT_FORM && depth < PDF_MAX_TREE_DEPTH) {
      const outer = box ?? boxOf(object);
      const count = p.FPDFFormObj_CountObjects(object);
      for (let at = 0; at < count; at += 1)
        visit(p.FPDFFormObj_GetObject(object, at), depth + 1, outer);
      return;
    }
    if (type === OBJECT_TEXT) {
      visibleText ||= p.FPDFTextObj_GetTextRenderMode(object) !== TEXT_INVISIBLE;
      return;
    }
    if (type !== OBJECT_IMAGE) return;
    const [left, bottom, right, top] = box ?? boxOf(object);
    const area = Math.max(0, right - left) * Math.max(0, top - bottom);
    if (area <= largest.area) return;
    const read = p.FPDFImageObj_GetImageMetadata(object, page, meta);
    const width = read ? file.runtime.getValue(meta, 'i32') >>> 0 : 0;
    const height = read ? file.runtime.getValue(meta + 4, 'i32') >>> 0 : 0;
    largest.area = area;
    largest.dpi = Math.round(
      Math.max(
        (width * POINTS_AN_INCH) / (right - left),
        (height * POINTS_AN_INCH) / (top - bottom),
      ),
    );
  };
  try {
    const count = p.FPDFPage_CountObjects(page);
    for (let at = 0; at < count; at += 1) visit(p.FPDFPage_GetObject(page, at), 0, null);
  } finally {
    file.free(meta);
    file.free(bounds);
  }
  return { largest, visibleText };
}

/** Whether the page's text layer holds any character that is not space. */
function hasText(file: ReaderFile, page: number): boolean {
  const { p } = file;
  const text = p.FPDFText_LoadPage(page);
  if (!text) return false;
  try {
    const count = p.FPDFText_CountChars(text);
    for (let at = 0; at < count; at += 1) {
      const code = p.FPDFText_GetUnicode(text, at);
      if (code > MAX_CODE || !/\s/u.test(String.fromCodePoint(code || SPACE))) return true;
    }
    return false;
  } finally {
    p.FPDFText_ClosePage(text);
  }
}

/** Page `index` judged as a scan; null where there is no such page. */
export function readPageScan(file: ReaderFile, index: number): PageScan | null {
  const { p } = file;
  return file.withPage(index, (page) => {
    const whole = p.FPDF_GetPageWidthF(page) * p.FPDF_GetPageHeightF(page);
    const { largest, visibleText } = objectsOf(file, page);
    const covers = whole > 0 && largest.area >= PDF_SCAN_PICTURE_SHARE * whole;
    return {
      scan: covers && !visibleText,
      text: hasText(file, page),
      dpi: covers ? largest.dpi : 0,
    };
  });
}
