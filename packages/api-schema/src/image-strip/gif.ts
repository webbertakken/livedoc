// A GIF with its picture alone (docs/specs/009-elements/images.md "What a stored picture holds"): its frames, how long
// each stays and how often they repeat; comments, texts, a program's own data and everything behind the end go.
import { joined, tag } from '../image-bytes';

const HEAD_BYTES = 13;
const EXTENSION = 0x21;
const FRAME = 0x2c;
const CONTROL = 0xf9;
const APPLICATION = 0xff;
const PLAIN_TEXT = 0x01;
const TRAILER = 0x3b;
/** A frame's place and size, after its introducer, with its flags last. */
const FRAME_HEAD_BYTES = 10;
/** The two names a repeat count is kept under. */
const REPEATS = ['NETSCAPE2.0', 'ANIMEXTS1.0'];
/** A frame's control up to its closing zero: its introducer, its label, its length (4) and what it says. */
const CONTROL_BYTES = 7;
/** A repeat's sub-block: its length, its number 1, and the count. */
const REPEAT_BYTES = 4;

/** The bytes of the colour table the flags name. */
const tableBytes = (flags: number): number => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);

/** Where the sub-blocks that begin at `from` end, past their closing zero; the file's end where it is cut off. */
function subBlocksEnd(bytes: Uint8Array, from: number): number {
  let at = from;
  while (at < bytes.length && bytes[at] !== 0) at += bytes[at]! + 1;
  return Math.min(at + 1, bytes.length);
}

/** An animation's repeat count, and nothing a program wrote beside it. */
function repeatOnly(bytes: Uint8Array, at: number): Uint8Array | null {
  if (!REPEATS.some((name) => tag(bytes, at + 3, name))) return null;
  const count = at + 14;
  if (bytes[count] !== 3 || bytes[count + 1] !== 1) return null;
  return joined([bytes.subarray(at, count + REPEAT_BYTES), [0]]);
}

/** The GIF with its picture alone, or null where it holds none that can be read. One cut off is kept as far as it goes. */
export function strippedGif(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (bytes.length < HEAD_BYTES) return null;
  let at = HEAD_BYTES + tableBytes(bytes[10]!);
  const kept: Uint8Array[] = [bytes.subarray(0, at)];
  let drawn = false;
  // How the next frame is shown: a control goes with the frame, or the text, that it stands before.
  let control: Uint8Array | null = null;
  while (at < bytes.length && bytes[at] !== TRAILER) {
    if (bytes[at] === FRAME) {
      const data = at + FRAME_HEAD_BYTES + tableBytes(bytes[at + FRAME_HEAD_BYTES - 1] ?? 0) + 1;
      const end = subBlocksEnd(bytes, data);
      if (data >= bytes.length) break;
      if (control) kept.push(control);
      kept.push(bytes.subarray(at, end));
      if (bytes[end - 1] !== 0) kept.push(Uint8Array.of(0));
      control = null;
      drawn = true;
      at = end;
    } else if (bytes[at] === EXTENSION) {
      const label = bytes[at + 1];
      const end = subBlocksEnd(bytes, at + 2);
      if (label === CONTROL && bytes[at + 2] === CONTROL_BYTES - 3)
        control = joined([bytes.subarray(at, at + CONTROL_BYTES), [0]]);
      if (label === PLAIN_TEXT) control = null;
      const repeat = label === APPLICATION ? repeatOnly(bytes, at) : null;
      if (repeat) kept.push(repeat);
      at = end;
    } else break;
  }
  if (!drawn) return null;
  return joined([...kept, [TRAILER]]);
}
