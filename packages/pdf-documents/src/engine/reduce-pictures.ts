// Balanced's pictures (docs/specs/035-pdf-documents/document-tools.md "Balanced, in the file"), as the reader sees the
// pages draw them: every image the pages and their forms draw, its resolution where it is drawn largest, and, for
// each worth it, its rewrite: downsampled, a photograph as JPEG. Each is named by its stored bytes, which is how the
// writer finds the same picture among its objects; nothing of the file is changed here.
import { DarkPages } from '../dark-pages';
import type { PageMatrix } from '../engine-contract';
import { PDF_MAX_TREE_DEPTH, PDF_PICTURE_HANDED_MAX_PIXELS } from '../limits';
import { downsample, type Pixels } from '../picture-resample';
import { deflated } from './deflated';
import { compose, IDENTITY, matrixOf } from './object-matrix';
import type { Pdfium } from './reader';
import { ReaderFile } from './reader-file';
import { pixelsOf, rawBytes } from './read-pictures';

// FPDF_PAGEOBJ_IMAGE and FPDF_PAGEOBJ_FORM.
const OBJECT_IMAGE = 3;
const OBJECT_FORM = 5;
// FPDF_IMAGEOBJ_METADATA: width and height, two DPIs, bits a pixel (uint32 at 16).
const METADATA_BYTES = 28;
const BITS_AT = 16;
/** A point is 1/72 of an inch. */
const POINTS_AN_INCH = 72;

/** Encodes RGBA pixels as a JPEG at a quality of 100; null where it cannot. */
export type JpegEncode = (
  rgba: Uint8Array,
  width: number,
  height: number,
  quality: number,
) => Promise<Uint8Array | null>;

/** What a preset asks of pictures: the resolution, how far above it one is downsampled, and the JPEG quality. */
export type PictureTarget = {
  readonly dpi: number;
  readonly ratio: number;
  readonly quality: number;
};

/** A picture written anew: its stored bytes, size and colours, and whether they are a JPEG. */
export type PictureRewrite = {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly grey: boolean;
  readonly jpeg: boolean;
};

/** A picture's name by its stored bytes: their length and two hashes of them. */
export function pictureKey(bytes: Uint8Array): string {
  let fnv = 0x811c9dc5;
  let djb = 5381;
  for (const byte of bytes) {
    fnv = Math.imul(fnv ^ byte, 0x01000193) >>> 0;
    djb = (Math.imul(djb, 33) + byte) >>> 0;
  }
  return `${bytes.length}:${fnv.toString(16)}:${djb.toString(16)}`;
}

/** The resolution a matrix draws `width` by `height` pixels at, the lower of its two ways; none where it is flat. */
function dpiOf([a, b, c, d]: PageMatrix, width: number, height: number): number | null {
  const across = Math.hypot(a, b);
  const down = Math.hypot(c, d);
  if (across <= 0 || down <= 0) return null;
  return Math.min((width * POINTS_AN_INCH) / across, (height * POINTS_AN_INCH) / down);
}

/** A picture found: where it is first drawn, as indexes from the page down through forms, and its least resolution. */
type Found = { page: number; path: number[]; dpi: number; width: number; height: number };

/** Every picture of more than one bit a pixel the pages draw, by its stored bytes. */
function findPictures(file: ReaderFile): Map<string, Found> {
  const { p } = file;
  const found = new Map<string, Found>();
  const meta = file.alloc(METADATA_BYTES);
  const matrix = file.alloc(24);
  try {
    for (let index = 0; index < file.count; index += 1)
      file.withPage(index, (page) => {
        const visit = (object: number, outer: PageMatrix, path: number[]): void => {
          const type = p.FPDFPageObj_GetType(object);
          if (type !== OBJECT_IMAGE && (type !== OBJECT_FORM || path.length > PDF_MAX_TREE_DEPTH))
            return;
          const own = matrixOf(file, object, matrix);
          if (!own) return;
          const placed = compose(own, outer);
          if (type === OBJECT_FORM) {
            const count = p.FPDFFormObj_CountObjects(object);
            for (let at = 0; at < count; at += 1)
              visit(p.FPDFFormObj_GetObject(object, at), placed, [...path, at]);
            return;
          }
          if (!p.FPDFImageObj_GetImageMetadata(object, page, meta)) return;
          const width = file.runtime.getValue(meta, 'i32') >>> 0;
          const height = file.runtime.getValue(meta + 4, 'i32') >>> 0;
          const bits = file.runtime.getValue(meta + BITS_AT, 'i32') >>> 0;
          const dpi = dpiOf(placed, width, height);
          const raw = bits > 1 && dpi !== null ? rawBytes(file, object) : null;
          if (!raw || dpi === null) return;
          const key = pictureKey(raw);
          const before = found.get(key);
          if (!before) found.set(key, { page: index, path, dpi, width, height });
          else before.dpi = Math.min(before.dpi, dpi);
        };
        const count = p.FPDFPage_CountObjects(page);
        for (let at = 0; at < count; at += 1) visit(p.FPDFPage_GetObject(page, at), IDENTITY, [at]);
      });
  } finally {
    file.free(meta);
    file.free(matrix);
  }
  return found;
}

/** The image object at `path` of a loaded page. */
function objectAt(file: ReaderFile, page: number, [first, ...rest]: number[]): number {
  let object = file.p.FPDFPage_GetObject(page, first!);
  for (const at of rest) object = file.p.FPDFFormObj_GetObject(object, at);
  return object;
}

/** RGBA pixels as grey or RGB ones, grey where every pixel is. */
function coloursOf(rgba: Uint8Array, width: number, height: number): Pixels {
  let grey = true;
  for (let at = 0; at < rgba.length && grey; at += 4)
    grey = rgba[at] === rgba[at + 1] && rgba[at] === rgba[at + 2];
  const channels = grey ? 1 : 3;
  const data = new Uint8Array(width * height * channels);
  for (let pixel = 0; pixel < width * height; pixel += 1)
    for (let c = 0; c < channels; c += 1) data[pixel * channels + c] = rgba[pixel * 4 + c]!;
  return { data, width, height, channels };
}

const rgbaOf = ({ data, width, height, channels }: Pixels): Uint8Array => {
  const out = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    for (let c = 0; c < 3; c += 1)
      out[pixel * 4 + c] = data[pixel * channels + (channels === 1 ? 0 : c)]!;
    out[pixel * 4 + 3] = 255;
  }
  return out;
};

/** One picture's rewrite, or null where it is left as it is. */
async function rewriteOf(
  pixels: Pixels,
  downsampled: boolean,
  target: PictureTarget,
  jpeg: JpegEncode | null,
): Promise<PictureRewrite | null> {
  const rgba = rgbaOf(pixels);
  if (jpeg && DarkPages.isPhotograph(new Uint8ClampedArray(rgba.buffer))) {
    const data = await jpeg(rgba, pixels.width, pixels.height, target.quality);
    if (data) return { data, width: pixels.width, height: pixels.height, grey: false, jpeg: true };
  }
  if (!downsampled) return null;
  return {
    data: await deflated(pixels.data),
    width: pixels.width,
    height: pixels.height,
    grey: pixels.channels === 1,
    jpeg: false,
  };
}

/**
 * The pictures of `bytes` to rewrite for `target`, by their stored bytes; a JPEG is rewritten only where it is
 * downsampled. Null where the reader cannot open the file.
 */
export async function picturesToRewrite(
  pdfium: Pdfium,
  bytes: Uint8Array,
  password: string | null,
  target: PictureTarget,
  jpeg: JpegEncode | null,
): Promise<Map<string, PictureRewrite> | null> {
  const file = new ReaderFile(pdfium);
  try {
    if (!file.load(bytes, password ?? '')) return null;
    file.count = pdfium.FPDF_GetPageCount(file.doc);
    const rewrites = new Map<string, PictureRewrite>();
    for (const [key, found] of findPictures(file)) {
      if (found.width * found.height > PDF_PICTURE_HANDED_MAX_PIXELS) continue;
      const downsampled = found.dpi > target.dpi * target.ratio;
      const decoded = file.withPage(found.page, (page) => {
        const object = objectAt(file, page, found.path);
        const filters = pdfium.FPDFImageObj_GetImageFilterCount(object);
        const name = file.alloc(16);
        try {
          const size = filters === 1 ? pdfium.FPDFImageObj_GetImageFilter(object, 0, name, 16) : 0;
          const isJpeg = size > 1 && file.latin1(name, size - 1) === 'DCTDecode';
          return isJpeg && !downsampled ? null : pixelsOf(file, object);
        } finally {
          file.free(name);
        }
      });
      if (!decoded || decoded.type !== 'rgba') continue;
      let pixels = coloursOf(decoded.pixels, decoded.width, decoded.height);
      if (downsampled) {
        const scale = target.dpi / found.dpi;
        pixels = downsample(
          pixels,
          Math.max(1, Math.round(pixels.width * scale)),
          Math.max(1, Math.round(pixels.height * scale)),
        );
      }
      const rewrite = await rewriteOf(pixels, downsampled, target, jpeg);
      if (rewrite) rewrites.set(key, rewrite);
    }
    return rewrites;
  } finally {
    file.close();
  }
}
