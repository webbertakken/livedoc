// Whether a picture still shows anything under a redaction (docs/specs/035-pdf-documents/redaction-and-protection.md
// "The test of a redaction"): applying writes the pixels under a box all alike, the picture's and its masks', without
// loss. So every pixel wholly under a box is read, and is to be the same as every other; a picture kept in a form that
// is not read here, a photograph's or a scan's, was not written by applying and is not blank.
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfStream,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';
import { PageView } from '../page-view';
import { boundsUnder } from '../redaction-boxes';
import { resolved } from './page-content';

/** Filters without loss, which hold samples as they are. */
const PLAIN_FILTERS: ReadonlySet<string> = new Set([
  ...['FlateDecode', 'Fl', 'LZWDecode', 'LZW', 'RunLengthDecode', 'RL'],
  ...['ASCIIHexDecode', 'AHx', 'ASCII85Decode', 'A85'],
]);
const PARTS: Readonly<Record<string, number>> = {
  ...{ DeviceGray: 1, G: 1, CalGray: 1, Indexed: 1, I: 1, Separation: 1 },
  ...{ DeviceRGB: 3, RGB: 3, CalRGB: 3, Lab: 3, DeviceCMYK: 4, CMYK: 4 },
};

const numberIn = (pdf: PDF, dict: PdfDict, key: string): number => {
  const value = resolved(pdf, dict.get(key));
  return value instanceof PdfNumber ? value.value : 0;
};

/** How many samples a pixel of a colour space has; null for a space that is not read. */
function partsOf(pdf: PDF, value: PdfObject | undefined): number | null {
  const space = resolved(pdf, value);
  if (space instanceof PdfName) return PARTS[space.value] ?? null;
  if (!(space instanceof PdfArray)) return null;
  const family = resolved(pdf, space.at(0));
  const second = resolved(pdf, space.at(1));
  if (!(family instanceof PdfName)) return null;
  if (family.value === 'ICCBased')
    return second instanceof PdfStream ? numberIn(pdf, second, 'N') || null : null;
  if (family.value === 'DeviceN') return second instanceof PdfArray ? second.length : null;
  return PARTS[family.value] ?? null;
}

function isPlain(pdf: PDF, picture: PdfStream): boolean {
  const filter = resolved(pdf, picture.get('Filter'));
  const filters = filter instanceof PdfArray ? filter.toArray() : filter ? [filter] : [];
  return filters.every((each) => {
    const name = resolved(pdf, each);
    return name instanceof PdfName && PLAIN_FILTERS.has(name.value);
  });
}

/** The pixels wholly under a box, by row: the first and one past the last of each. */
function* rowsUnder(
  box: Box,
  matrix: PageMatrix,
  width: number,
  height: number,
): Generator<readonly [row: number, from: number, to: number]> {
  const back = PageView.undone(matrix);
  if (!back) return;
  // A pixel's own place on the page: across from the left, down from the top.
  const pixel = PageView.compose([1 / width, 0, 0, -1 / height, 0, 1], matrix);
  const [left, bottom, right, top] = boundsUnder(box, back);
  const [first, last] = [
    Math.max(0, Math.floor(left * width)),
    Math.min(width, Math.ceil(right * width)),
  ];
  const [above, below] = [
    Math.max(0, Math.floor((1 - top) * height)),
    Math.min(height, Math.ceil((1 - bottom) * height)),
  ];
  const isWithin = (x: number, y: number): boolean => {
    const at = boundsUnder([x, y, x + 1, y + 1], pixel);
    return at[0] >= box[0] && at[1] >= box[1] && at[2] <= box[2] && at[3] <= box[3];
  };
  for (let row = above; row < below; row += 1) {
    let from = first;
    while (from < last && !isWithin(from, row)) from += 1;
    let to = last;
    while (to > from && !isWithin(to - 1, row)) to -= 1;
    if (to > from) yield [row, from, to];
  }
}

/** Whether every pixel of `picture` wholly under a box is the same as the others there, and so its masks'. */
export function isBlankUnder(
  pdf: PDF,
  picture: PdfStream,
  matrix: PageMatrix,
  boxes: readonly Box[],
): boolean {
  const [width, height] = [numberIn(pdf, picture, 'Width'), numberIn(pdf, picture, 'Height')];
  const masks = ['SMask', 'Mask'].flatMap((key) => {
    const mask = resolved(pdf, picture.get(key));
    return mask instanceof PdfStream ? [mask] : [];
  });
  if (!masks.every((mask) => isBlankUnder(pdf, mask, matrix, boxes))) return false;
  if (!(width > 0) || !(height > 0)) return true;
  const under = boxes.map((box) => [...rowsUnder(box, matrix, width, height)]);
  if (under.every((rows) => rows.length === 0)) return true;
  const stencil = resolved(pdf, picture.get('ImageMask'));
  const isStencil = stencil instanceof PdfBool && stencil.value;
  const depth = isStencil ? 1 : numberIn(pdf, picture, 'BitsPerComponent');
  const parts = isStencil ? 1 : partsOf(pdf, picture.get('ColorSpace'));
  if (!parts || !(depth > 0) || !isPlain(pdf, picture)) return false;
  let samples: Uint8Array;
  try {
    samples = picture.getDecodedData();
  } catch {
    return false;
  }
  const bits = depth * parts;
  const stride = Math.ceil((width * bits) / 8);
  if (samples.length < stride * height) return false;
  /** One pixel's bits, eight at a time. */
  const pixelAt = (row: number, column: number): string => {
    let read = '';
    for (let bit = column * bits; bit < (column + 1) * bits; bit += 8) {
      const at = row * stride + (bit >> 3);
      const size = Math.min(8, (column + 1) * bits - bit);
      const pair = (samples[at]! << 8) | (samples[at + 1] ?? 0);
      read += String.fromCharCode((pair >> (16 - (bit & 7) - size)) & ((1 << size) - 1));
    }
    return read;
  };
  return under.every((rows) => {
    const first = rows[0] && pixelAt(rows[0][0], rows[0][1]);
    return rows.every(([row, from, to]) => {
      for (let column = from; column < to; column += 1)
        if (pixelAt(row, column) !== first) return false;
      return true;
    });
  });
}
