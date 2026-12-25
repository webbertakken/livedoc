// A PNG with its picture alone (docs/specs/009-elements/images.md "What a stored picture holds"): the chunks that draw
// it, its frames where it moves, and nothing else. A drawing program's own copy of the drawing, a screenshot's notes,
// a camera's Exif, texts, dates and everything behind the end go.
import { crc32 } from '@livedoc/office-packages';
import { asciiBytes, byteWriter, joined, nameAt, u32be, u32beBytes } from '../image-bytes';
import { orientationOnly } from './exif-orientation';
import { colourProfileOnly } from './icc-profile';

const SIGNATURE_BYTES = 8;
/** A chunk's length and name before its data, and its checksum after it. */
const HEAD_BYTES = 8;
const CHECK_BYTES = 4;
/** The most a colour profile unfolds to: past it a file is not carrying colours. Safe range 1 to 16 MB. */
const MAX_PROFILE_BYTES = 4 * 1024 * 1024;

const DRAWS_PICTURE = new Set(
  `CgBI IHDR PLTE IDAT tRNS bKGD hIST sBIT sPLT gAMA cHRM sRGB cICP mDCV cLLI mDCv cLLi pHYs acTL fcTL fdAT`.split(
    ' ',
  ),
);

function chunk(name: string, data: Uint8Array | readonly number[]): Uint8Array {
  const named = joined([asciiBytes(name), data]);
  return joined([u32beBytes(data.length), named, u32beBytes(crc32(named))]);
}

async function through(
  data: Uint8Array<ArrayBuffer>,
  change: CompressionStream | DecompressionStream,
  most = Infinity,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = new Blob([data]).stream().pipeThrough<Uint8Array>(change).getReader();
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    size += read.value.length;
    if (size > most) {
      await reader.cancel();
      return null;
    }
    parts.push(read.value);
  }
  return joined(parts);
}

/** The colour profile's chunk with its colours alone; null where it cannot be read, so it goes. */
async function profileChunk(data: Uint8Array): Promise<Uint8Array | null> {
  // Its name, a zero, the way it is folded (zlib alone), then the profile.
  const name = data.indexOf(0);
  if (name < 1 || data[name + 1] !== 0) return null;
  try {
    const folded = data.slice(name + 2);
    const profile = await through(folded, new DecompressionStream('deflate'), MAX_PROFILE_BYTES);
    const only = profile && colourProfileOnly(profile);
    if (!only) return null;
    const again = await through(only, new CompressionStream('deflate'));
    return chunk('iCCP', joined([asciiBytes('Colours'), [0, 0], again!]));
  } catch {
    return null;
  }
}

/** The PNG with its picture alone, or null where it holds none that can be read. One cut off is kept as far as it goes. */
export async function strippedPng(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer> | null> {
  const kept = byteWriter(bytes.length);
  kept.put(bytes.subarray(0, SIGNATURE_BYTES));
  // A picture has one profile and lies one way: what more there is of either would only cost time.
  let profiled = false;
  let turned = false;
  let drawn = false;
  let at = SIGNATURE_BYTES;
  while (at + HEAD_BYTES + CHECK_BYTES <= bytes.length) {
    const length = u32be(bytes, at);
    const name = nameAt(bytes, at + 4);
    const end = at + HEAD_BYTES + length + CHECK_BYTES;
    if (name === 'IEND') break;
    const data = bytes.subarray(at + HEAD_BYTES, Math.min(end - CHECK_BYTES, bytes.length));
    // The last pixels of a file cut off: what came of them is drawn, as a browser draws it.
    if (end > bytes.length) {
      if (name === 'IDAT') kept.put(chunk(name, data));
      drawn ||= name === 'IDAT';
      break;
    }
    if (DRAWS_PICTURE.has(name)) kept.put(bytes.subarray(at, end));
    else if (name === 'iCCP' && !profiled) {
      profiled = true;
      kept.put((await profileChunk(data)) ?? []);
    } else if (name === 'eXIf' && !turned) {
      turned = true;
      const way = orientationOnly(data);
      if (way) kept.put(chunk('eXIf', way));
    }
    drawn ||= name === 'IDAT';
    at = end;
  }
  if (!drawn) return null;
  kept.put(chunk('IEND', []));
  return kept.written();
}
