// A WebP with its picture alone (docs/specs/009-elements/images.md "What a stored picture holds"): its frames, how they
// move, its see-through and its colours; Exif but for the way up, XMP, unknown chunks and everything behind the end go.
import {
  asciiBytes,
  byteWriter,
  type ByteWriter,
  nameAt,
  tag,
  u32le,
  u32leBytes,
} from '../image-bytes';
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
/** What VP8X says: its flags and the picture's size. It is the first chunk or none. */
const EXTENDED_BYTES = 10;
const FLAGS_AT = HEAD_BYTES + CHUNK_HEAD_BYTES;

const putChunk = (out: ByteWriter, name: string, data: Uint8Array | readonly number[]): void =>
  out.put(asciiBytes(name), u32leBytes(data.length), data, data.length % 2 ? [0] : []);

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

function frame(data: Uint8Array): Uint8Array {
  const kept = byteWriter(data.length);
  kept.put(data.subarray(0, FRAME_HEAD_BYTES));
  for (const [name, own] of chunksOf(data, FRAME_HEAD_BYTES))
    if (PICTURE.includes(name)) putChunk(kept, name, own);
  return kept.written();
}

/** Exif as a WebP holds it: a TIFF block, by some programs after JPEG's own name for it. */
const tiffOf = (data: Uint8Array): Uint8Array =>
  tag(data, 0, 'Exif\0\0') ? data.subarray(6) : data;

/** The WebP with its picture alone, or null where it holds none that can be read. */
export function strippedWebp(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const kept = byteWriter(bytes.length);
  // How long it is comes last.
  kept.put(asciiBytes('RIFF'), [0, 0, 0, 0], asciiBytes('WEBP'));
  let extended = false;
  let first = true;
  let flags = 0;
  let drawn = false;
  // What the file says of its own length: anything behind it is not the picture's.
  const own = bytes.subarray(0, CHUNK_HEAD_BYTES + u32le(bytes, 4));
  for (const [name, data] of chunksOf(own, HEAD_BYTES)) {
    if (PICTURE.includes(name) || name === 'ANIM') putChunk(kept, name, data);
    else if (name === 'ANMF') putChunk(kept, name, frame(data));
    else if (name === 'VP8X' && first && data.length >= EXTENDED_BYTES) {
      putChunk(kept, name, data.subarray(0, EXTENDED_BYTES));
      extended = true;
    } else if (name === 'ICCP' && !(flags & HAS_ICC)) {
      const profile = colourProfileOnly(data);
      if (profile) putChunk(kept, name, profile);
      if (profile) flags |= HAS_ICC;
    } else if (name === 'EXIF' && !(flags & HAS_EXIF)) {
      const turned = orientationOnly(tiffOf(data));
      if (turned) putChunk(kept, name, turned);
      if (turned) flags |= HAS_EXIF;
    }
    first = false;
    drawn ||= name === 'VP8 ' || name === 'VP8L' || name === 'ANMF';
  }
  if (!drawn) return null;
  const stored = kept.written();
  stored.set(u32leBytes(stored.length - CHUNK_HEAD_BYTES), 4);
  if (extended) stored[FLAGS_AT] = (stored[FLAGS_AT]! & ~(HAS_ICC | HAS_EXIF | HAS_XMP)) | flags;
  return stored;
}
