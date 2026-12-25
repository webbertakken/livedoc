// A WebP with its picture alone (docs/specs/009-elements/images.md "What a stored picture holds"): its frames, how they
// move, its see-through and its colours; Exif but for the way up, XMP, unknown chunks and everything behind the end go.
import { asciiBytes, joined, nameAt, tag, u32le, u32leBytes } from '../image-bytes';
import { orientationOnly } from './exif-orientation';
import { colourProfileOnly } from './icc-profile';

const HEAD_BYTES = 12;
const CHUNK_HEAD_BYTES = 8;
/** What an animation's frame says of its place and time, before its own chunks. */
const FRAME_HEAD_BYTES = 16;

const PICTURE = ['VP8 ', 'VP8L', 'ALPH'];
/** VP8X's flags for the chunks that may go. */
const HAS_ICC = 0x20;
const HAS_EXIF = 0x08;
const HAS_XMP = 0x04;
/** What VP8X says: its flags and the picture's size. */
const EXTENDED_BYTES = 10;

function chunk(name: string, data: Uint8Array | readonly number[]): Uint8Array {
  return joined([asciiBytes(name), u32leBytes(data.length), data, data.length % 2 ? [0] : []]);
}

/** The chunks from `at`, in order; the last one of a file cut off as far as it goes. */
function* chunksOf(bytes: Uint8Array, from: number): Generator<[string, Uint8Array]> {
  let at = from;
  while (at + CHUNK_HEAD_BYTES <= bytes.length) {
    const length = u32le(bytes, at + 4);
    yield [
      nameAt(bytes, at),
      bytes.subarray(at + CHUNK_HEAD_BYTES, at + CHUNK_HEAD_BYTES + length),
    ];
    at += CHUNK_HEAD_BYTES + length + (length % 2);
  }
}

const frame = (data: Uint8Array): Uint8Array =>
  joined([
    data.subarray(0, FRAME_HEAD_BYTES),
    ...[...chunksOf(data, FRAME_HEAD_BYTES)]
      .filter(([name]) => PICTURE.includes(name))
      .map(([name, own]) => chunk(name, own)),
  ]);

/** Exif as a WebP holds it: a TIFF block, by some programs after JPEG's own name for it. */
const tiffOf = (data: Uint8Array): Uint8Array =>
  tag(data, 0, 'Exif\0\0') ? data.subarray(6) : data;

/** The WebP with its picture alone, or null where it holds none that can be read. */
export function strippedWebp(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const kept: Uint8Array[] = [];
  let extended: Uint8Array | null = null;
  let flags = 0;
  let drawn = false;
  // What the file says of its own length: anything behind it is not the picture's.
  const own = bytes.subarray(0, CHUNK_HEAD_BYTES + u32le(bytes, 4));
  for (const [name, data] of chunksOf(own, HEAD_BYTES)) {
    if (PICTURE.includes(name)) kept.push(chunk(name, data));
    else if (name === 'ANIM') kept.push(chunk(name, data));
    else if (name === 'ANMF') kept.push(chunk(name, frame(data)));
    else if (name === 'VP8X' && data.length >= EXTENDED_BYTES) {
      extended = chunk(name, data.subarray(0, EXTENDED_BYTES));
      kept.push(extended);
    } else if (name === 'ICCP') {
      const profile = colourProfileOnly(data);
      if (profile) kept.push(chunk(name, profile));
      if (profile) flags |= HAS_ICC;
    } else if (name === 'EXIF') {
      const turned = orientationOnly(tiffOf(data));
      if (turned) kept.push(chunk(name, turned));
      if (turned) flags |= HAS_EXIF;
    }
    drawn ||= name === 'VP8 ' || name === 'VP8L' || name === 'ANMF';
  }
  if (!drawn) return null;
  if (extended)
    extended[CHUNK_HEAD_BYTES] =
      (extended[CHUNK_HEAD_BYTES]! & ~(HAS_ICC | HAS_EXIF | HAS_XMP)) | flags;
  const body = joined([asciiBytes('WEBP'), ...kept]);
  return joined([asciiBytes('RIFF'), u32leBytes(body.length), body]);
}
