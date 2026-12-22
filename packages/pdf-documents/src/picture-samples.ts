// A picture's packed samples with what lies outside a box of it taken out (docs/specs/035-pdf-documents/redaction-and-
// protection.md "Cutting a picture to what shows"): every pixel outside takes the samples of the nearest pixel kept, so
// the picture's size, colour space and bits stay, its shown pixels are exact, and nothing tells what stood there. Pure.
import { PDF_PICTURE_CUT_MARGIN_PX } from './limits';
import type { PixelBox } from './dark-pages';

/** What shows of a picture, in its own unit square, left, bottom, right, top; null where nothing of it does. */
export type ShownPart = readonly [number, number, number, number] | null;

/** Packed samples: rows from the top, each on a whole byte, `bits` a pixel in all its channels. */
export type Samples = {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly bits: number;
};

// A pixel's edge reached by less than this is not shown: what a matrix read as floats is off by.
const EDGE = 1e-3;

const within = (n: number, most: number): number => Math.min(Math.max(n, 0), most);

const rowBytes = ({ width, bits }: Pick<Samples, 'width' | 'bits'>): number =>
  Math.ceil((width * bits) / 8);

export const PictureSamples = {
  /**
   * The pixels of a `width` by `height` picture kept where `shown` of it shows, widened by its margin; null where
   * nothing shows, and the whole picture where all of it does.
   */
  kept: (
    shown: ShownPart,
    width: number,
    height: number,
    margin = PDF_PICTURE_CUT_MARGIN_PX,
  ): PixelBox | null => {
    if (!shown) return null;
    const [left, bottom, right, top] = shown;
    return {
      x0: within(Math.floor(left * width + EDGE) - margin, width),
      x1: within(Math.ceil(right * width - EDGE) + margin, width),
      // A picture's rows run from its top, its unit square from its bottom.
      y0: within(Math.floor((1 - top) * height + EDGE) - margin, height),
      y1: within(Math.ceil((1 - bottom) * height - EDGE) + margin, height),
    };
  },

  /** Whether `kept` is the whole of a `width` by `height` picture: nothing of it is hidden. */
  isWhole: (kept: PixelBox | null, width: number, height: number): boolean =>
    kept !== null && kept.x0 === 0 && kept.y0 === 0 && kept.x1 === width && kept.y1 === height,

  /** Whether `data` holds every row of the picture. */
  areWhole: (samples: Samples): boolean =>
    samples.data.length >= rowBytes(samples) * samples.height,

  /** The samples with every pixel outside `kept` as the nearest one in it; all zeroes where nothing is kept. */
  cut: (samples: Samples, kept: PixelBox | null): Uint8Array => {
    const { data, width, height, bits } = samples;
    const row = rowBytes(samples);
    const out = new Uint8Array(row * height);
    if (!kept || kept.x1 <= kept.x0 || kept.y1 <= kept.y0) return out;
    out.set(data.subarray(kept.y0 * row, kept.y1 * row), kept.y0 * row);
    for (let y = kept.y0; y < kept.y1; y += 1) {
      const line = out.subarray(y * row, (y + 1) * row);
      if (bits % 8 === 0) {
        const step = bits / 8;
        const first = line.slice(kept.x0 * step, (kept.x0 + 1) * step);
        const last = line.slice((kept.x1 - 1) * step, kept.x1 * step);
        for (let x = 0; x < kept.x0; x += 1) line.set(first, x * step);
        for (let x = kept.x1; x < width; x += 1) line.set(last, x * step);
      } else {
        copyBits(line, bits, kept.x0, 0, kept.x0);
        copyBits(line, bits, kept.x1 - 1, kept.x1, width);
      }
    }
    // The rows above and below are the nearest row kept, its own ends already filled.
    const first = out.slice(kept.y0 * row, (kept.y0 + 1) * row);
    const last = out.slice((kept.y1 - 1) * row, kept.y1 * row);
    for (let y = 0; y < kept.y0; y += 1) out.set(first, y * row);
    for (let y = kept.y1; y < height; y += 1) out.set(last, y * row);
    return out;
  },
} as const;

/** Writes the pixel at `from` of a row packed below a byte a pixel over those from `to` up to `end`. */
function copyBits(line: Uint8Array, bits: number, from: number, to: number, end: number): void {
  const read = (at: number): number => (line[at >> 3]! >> (7 - (at & 7))) & 1;
  const pixel = Array.from({ length: bits }, (_, bit) => read(from * bits + bit));
  for (let x = to; x < end; x += 1)
    for (let bit = 0; bit < bits; bit += 1) {
      const at = x * bits + bit;
      const mask = 0x80 >> (at & 7);
      line[at >> 3] = pixel[bit] ? line[at >> 3]! | mask : line[at >> 3]! & ~mask;
    }
}
