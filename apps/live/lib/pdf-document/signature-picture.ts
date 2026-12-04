// A drawn signature's picture (docs/specs/035-pdf-documents/signing.md "Drawn signatures"): what is decided about it,
// apart from the browser that draws it. Drawn and typed ones are cropped to their ink; an upload's paper turned clear
// on request; the pen's width follows the pressure a device gives; its natural size by its kind.
import {
  PDF_INITIALS_WIDTH_PT,
  PDF_SIGNATURE_PICTURE_MAX_BYTES,
  PDF_SIGNATURE_WIDTH_PT,
  type SigningKind,
} from '@livedoc/pdf-documents';
import {
  keepPicture,
  sniffPicture,
  type PictureDrawing,
  type PictureKept,
} from './custom-stamp-picture';

/** Pixels as a canvas holds them: four bytes each, red, green, blue and alpha, row by row. */
export type Raster = {
  readonly rgba: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
};

export type PixelBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** (default) The pen's width in canvas pixels at the pressure of a mouse (0.5). */
export const SIGNATURE_PEN_PX = 4;

/** (default) Each channel at least this is paper, to Make the paper transparent: a scan's off-white included. */
export const PAPER_WHITE = 240;

/** (default) The clear margin kept around the ink when a drawn or typed signature is cropped, in pixels. */
export const INK_MARGIN_PX = 8;

/** The box of every pixel with ink, padded by `margin` and held to the raster; null where there is none. */
export function inkBounds(
  { rgba, width, height }: Raster,
  margin = INK_MARGIN_PX,
): PixelBox | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      if (rgba[(y * width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  if (right < 0) return null;
  const x = Math.max(0, left - margin);
  const y = Math.max(0, top - margin);
  return {
    x,
    y,
    width: Math.min(width, right + 1 + margin) - x,
    height: Math.min(height, bottom + 1 + margin) - y,
  };
}

/** The pixels with their paper made clear: every pixel near white on each channel, its alpha 0. A copy. */
export function paperCleared(rgba: Uint8ClampedArray): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(rgba);
  for (let at = 0; at < out.length; at += 4)
    if (out[at]! >= PAPER_WHITE && out[at + 1]! >= PAPER_WHITE && out[at + 2]! >= PAPER_WHITE)
      out[at + 3] = 0;
  return out;
}

/** The pen's width at a pressure from 0 to 1: half to one and a half of the pen; none given (0), a mouse's. */
export const penWidth = (pressure: number): number =>
  SIGNATURE_PEN_PX * (0.5 + (pressure > 0 ? Math.min(pressure, 1) : 0.5));

/** Its natural size in points: a signature `PDF_SIGNATURE_WIDTH_PT` wide, initials `PDF_INITIALS_WIDTH_PT`. */
export function signatureNatural(
  kind: SigningKind,
  { width, height }: { readonly width: number; readonly height: number },
): { width: number; height: number } {
  const wide = kind === 'signature' ? PDF_SIGNATURE_WIDTH_PT : PDF_INITIALS_WIDTH_PT;
  return { width: wide, height: (height * wide) / width };
}

/** The ways a drawn signature is made (signing.md "Drawn signatures"). */
export const SIGNATURE_WAYS = ['drawn', 'typed', 'uploaded'] as const;
export type SignatureWay = (typeof SIGNATURE_WAYS)[number];

/** (default) The four script faces a typed signature is set in, from the mark faces. */
export const SIGNATURE_FACES = ['Caveat', 'Pacifico', 'Lobster', 'Amatic SC'] as const;
export type SignatureFace = (typeof SIGNATURE_FACES)[number];

/** A point of a drawn stroke, in the pad's pixels, with the pressure the device gave (0 where it gave none). */
export type SignaturePoint = { readonly x: number; readonly y: number; readonly pressure: number };
export type SignatureStroke = readonly SignaturePoint[];

/** What a signature is made from, by its way. */
export type SignatureSource =
  | { readonly way: 'drawn'; readonly strokes: readonly SignatureStroke[]; readonly colour: string }
  | {
      readonly way: 'typed';
      readonly name: string;
      readonly face: SignatureFace;
      readonly colour: string;
    }
  | {
      readonly way: 'uploaded';
      readonly bytes: Uint8Array<ArrayBuffer>;
      readonly transparent: boolean;
    };

/** What the browser does for a signature: draw strokes or a name into a PNG cropped to its ink, clear an upload's
 *  paper into a PNG; each null where nothing was drawn or it could not be read. */
export type SignatureRendering = {
  readonly strokes: (
    strokes: readonly SignatureStroke[],
    colour: string,
  ) => Promise<Uint8Array<ArrayBuffer> | null>;
  readonly typed: (
    name: string,
    face: SignatureFace,
    colour: string,
  ) => Promise<Uint8Array<ArrayBuffer> | null>;
  readonly cleared: (bytes: Uint8Array<ArrayBuffer>) => Promise<Uint8Array<ArrayBuffer> | null>;
};

/** Whether a source has something to make a signature of: a stroke, a name, a file. */
export function hasInk(source: SignatureSource): boolean {
  if (source.way === 'drawn') return source.strokes.some((stroke) => stroke.length > 0);
  if (source.way === 'typed') return source.name.trim() !== '';
  return source.bytes.byteLength > 0;
}

/**
 * A signature's picture as placed or kept: strokes or a name drawn by the browser, an upload as it came (a PNG, a JPEG
 * or an SVG, never a PDF) with its paper cleared where asked; each held to `PDF_CUSTOM_STAMP_MAX_SIDE_PX` and
 * `PDF_SIGNATURE_PICTURE_MAX_BYTES` as a custom stamp's picture is. Refused `unreadable` where nothing could be drawn
 * or read, `too_large` where no smaller drawing fits.
 */
export async function signaturePicture<Held>(
  source: SignatureSource,
  rendering: SignatureRendering,
  drawing: PictureDrawing<Held>,
): Promise<PictureKept> {
  const unreadable = { ok: false, refusal: 'unreadable' } as const;
  const kept = (bytes: Uint8Array<ArrayBuffer>) =>
    keepPicture(bytes, drawing, 0, PDF_SIGNATURE_PICTURE_MAX_BYTES);
  if (source.way === 'uploaded') {
    const sniffed = sniffPicture(source.bytes);
    if (sniffed === null || sniffed === 'pdf') return unreadable;
    const upload = await kept(source.bytes);
    if (!upload.ok || !source.transparent) return upload;
    const cleared = await rendering.cleared(upload.picture.bytes);
    return cleared ? kept(cleared) : unreadable;
  }
  const drawn =
    source.way === 'drawn'
      ? await rendering.strokes(source.strokes, source.colour)
      : await rendering.typed(source.name.trim(), source.face, source.colour);
  return drawn ? kept(drawn) : unreadable;
}
