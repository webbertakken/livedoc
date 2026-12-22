// Balanced's pictures (docs/specs/035-pdf-documents/document-tools.md "Balanced, in the file"), as the reader sees the
// pages draw them: every image the pages and their forms draw, its resolution where it is drawn largest, and, for
// each worth it, its rewrite: downsampled, a photograph as JPEG. Each is named by its stored bytes, which is how the
// writer finds the same picture among its objects; nothing of the file is changed here.
import { DarkPages } from '../dark-pages';
import { REDUCE_QUALITIES, type ReduceSettings } from '../reduce-settings';
import type { PageMatrix } from '../engine-contract';
import {
  PDF_MAX_TREE_DEPTH,
  PDF_PICTURE_HANDED_MAX_PIXELS,
  PDF_REDUCE_DOWNSAMPLE_RATIO,
} from '../limits';
import { downsample, type Pixels } from '../picture-resample';
import { deflated } from './deflated';
import { compose, IDENTITY, matrixOf } from './object-matrix';
import type { Pdfium } from './reader';
import { ReaderFile } from './reader-file';
import { pixelsOf, rawBytes } from './read-pictures';

// FPDF_PAGEOBJ_IMAGE and FPDF_PAGEOBJ_FORM.
const OBJECT_IMAGE = 3;
const OBJECT_FORM = 5;
// FPDF_IMAGEOBJ_METADATA: width and height, two DPIs, bits a pixel (uint32 at 16), colour space (at 20).
const METADATA_BYTES = 28;
const BITS_AT = 16;
const SPACE_AT = 20;
// FPDF_COLORSPACE_DEVICEGRAY and FPDF_COLORSPACE_CALGRAY.
const GREY_SPACES = new Set([1, 4]);
/** A point is 1/72 of an inch. */
const POINTS_AN_INCH = 72;

/** Encodes RGBA pixels as a JPEG at a quality of 100; null where it cannot. */
export type JpegEncode = (
  rgba: Uint8Array,
  width: number,
  height: number,
  quality: number,
) => Promise<Uint8Array | null>;

/** A picture's kind, as Advanced sets each (document-tools.md "Advanced"). */
export type PictureKind = 'colour' | 'grey' | 'mono';

/** What settings ask of each kind: the resolution to downsample to, null to leave it, and a JPEG's quality. */
export type PictureTargets = {
  readonly colour: { readonly dpi: number; readonly quality: number } | null;
  readonly grey: { readonly dpi: number; readonly quality: number } | null;
  readonly mono: number | null;
  /** How far above its resolution a picture is downsampled. */
  readonly ratio: number;
};

/** A picture written anew: its stored bytes, size and colours, and whether they are a JPEG. */
export type PictureRewrite = {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly grey: boolean;
  readonly jpeg: boolean;
  /** Bits a pixel: 8, or 1 for black and white. */
  readonly bits: 8 | 1;
};

/** What settings ask of each kind of picture. */
export function targetsOf(settings: ReduceSettings): PictureTargets {
  const of = ({ dpi, quality }: ReduceSettings['colour']) =>
    dpi === null ? null : { dpi, quality: REDUCE_QUALITIES[quality] };
  return {
    colour: of(settings.colour),
    grey: of(settings.grey),
    mono: settings.mono,
    ratio: PDF_REDUCE_DOWNSAMPLE_RATIO,
  };
}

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
type Found = {
  page: number;
  path: number[];
  dpi: number;
  width: number;
  height: number;
  kind: PictureKind;
};

/** Every picture the pages draw, by its stored bytes, with its kind. */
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
          const space = file.runtime.getValue(meta + SPACE_AT, 'i32');
          const kind: PictureKind = bits <= 1 ? 'mono' : GREY_SPACES.has(space) ? 'grey' : 'colour';
          const dpi = dpiOf(placed, width, height);
          const raw = dpi !== null ? rawBytes(file, object) : null;
          if (!raw || dpi === null) return;
          const key = pictureKey(raw);
          const before = found.get(key);
          if (!before) found.set(key, { page: index, path, dpi, width, height, kind });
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
export function coloursOf(rgba: Uint8Array, width: number, height: number): Pixels {
  let grey = true;
  for (let at = 0; at < rgba.length && grey; at += 4)
    grey = rgba[at] === rgba[at + 1] && rgba[at] === rgba[at + 2];
  const channels = grey ? 1 : 3;
  const data = new Uint8Array(width * height * channels);
  for (let pixel = 0; pixel < width * height; pixel += 1)
    for (let c = 0; c < channels; c += 1) data[pixel * channels + c] = rgba[pixel * 4 + c]!;
  return { data, width, height, channels };
}

/** Grey or RGB pixels as opaque RGBA ones. */
export const rgbaOf = ({ data, width, height, channels }: Pixels): Uint8Array => {
  const out = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    for (let c = 0; c < 3; c += 1)
      out[pixel * 4 + c] = data[pixel * channels + (channels === 1 ? 0 : c)]!;
    out[pixel * 4 + 3] = 255;
  }
  return out;
};

/** Grey pixels a bit each, packed from the left of each row: set where light, or where dark if `inverted`. */
export function oneBit({ data, width, height }: Pixels, inverted = false): Uint8Array {
  const row = Math.ceil(width / 8);
  const out = new Uint8Array(row * height);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      if (data[y * width + x]! >= 128 !== inverted) out[y * row + (x >> 3)]! |= 0x80 >> (x & 7);
  return out;
}

/** One picture's rewrite, or null where it is left as it is. */
async function rewriteOf(
  pixels: Pixels,
  downsampled: boolean,
  kind: PictureKind,
  quality: number,
  jpeg: JpegEncode | null,
): Promise<PictureRewrite | null> {
  const { width, height } = pixels;
  if (kind === 'mono')
    return {
      data: await deflated(oneBit(pixels)),
      width,
      height,
      grey: true,
      jpeg: false,
      bits: 1,
    };
  const rgba = rgbaOf(pixels);
  if (jpeg && DarkPages.isPhotograph(new Uint8ClampedArray(rgba.buffer))) {
    const data = await jpeg(rgba, width, height, quality);
    if (data) return { data, width, height, grey: false, jpeg: true, bits: 8 };
  }
  if (!downsampled) return null;
  return {
    data: await deflated(pixels.data),
    width,
    height,
    grey: pixels.channels === 1,
    jpeg: false,
    bits: 8,
  };
}

/** A picture's resolution and quality asked, by its kind; null where its kind is left as it is. */
function askedOf(kind: PictureKind, targets: PictureTargets) {
  if (kind === 'mono') return targets.mono === null ? null : { dpi: targets.mono, quality: 0 };
  return targets[kind];
}

/**
 * The pictures of `bytes` to rewrite for `targets`, by their stored bytes; a JPEG is rewritten only where it is
 * downsampled, black and white only where it is. Null where the reader cannot open the file.
 */
export async function picturesToRewrite(
  pdfium: Pdfium,
  bytes: Uint8Array,
  password: string | null,
  targets: PictureTargets,
  jpeg: JpegEncode | null,
): Promise<Map<string, PictureRewrite> | null> {
  const file = new ReaderFile(pdfium);
  try {
    if (!file.load(bytes, password ?? '')) return null;
    file.count = pdfium.FPDF_GetPageCount(file.doc);
    const rewrites = new Map<string, PictureRewrite>();
    for (const [key, found] of findPictures(file)) {
      const asked = askedOf(found.kind, targets);
      if (!asked || found.width * found.height > PDF_PICTURE_HANDED_MAX_PIXELS) continue;
      const downsampled = found.dpi > asked.dpi * targets.ratio;
      if (found.kind === 'mono' && !downsampled) continue;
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
      if (found.kind === 'mono' && pixels.channels !== 1) continue;
      if (downsampled) {
        const scale = asked.dpi / found.dpi;
        pixels = downsample(
          pixels,
          Math.max(1, Math.round(pixels.width * scale)),
          Math.max(1, Math.round(pixels.height * scale)),
        );
      }
      const rewrite = await rewriteOf(pixels, downsampled, found.kind, asked.quality, jpeg);
      if (rewrite) rewrites.set(key, rewrite);
    }
    return rewrites;
  } finally {
    file.close();
  }
}
