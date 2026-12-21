// A page drawn by the engine as a PNG (docs/specs/035-pdf-documents/agents.md "Reading": a page's picture): its RGBA
// rows, each under filter 0, packed by the platform's own packer as PNG's IDAT asks (zlib), in a Worker, Node and a
// browser alike.
import { crc32 } from '@livedoc/office-packages';
import { deflated } from './deflated';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Bit depth 8, colour type 6 (RGBA). */
const RGBA_EIGHT_BITS = [8, 6, 0, 0, 0];

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let at = 0; at < 4; at += 1) out[4 + at] = type.charCodeAt(at);
  out.set(body, 8);
  view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

/** The picture as a PNG file. */
export async function pagePng(picture: {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray | Uint8Array;
}): Promise<Uint8Array<ArrayBuffer>> {
  const { width, height, rgba } = picture;
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set(RGBA_EIGHT_BITS, 8);
  const row = width * 4;
  const rows = new Uint8Array((row + 1) * height);
  for (let y = 0; y < height; y += 1)
    rows.set(rgba.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
  const parts = [
    Uint8Array.from(SIGNATURE),
    chunk('IHDR', header),
    chunk('IDAT', await deflated(rows)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const file = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}
