// What a JPEG says beside its picture (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row reads
// and removes"): where and when it was taken and with what (Exif, XMP, IPTC), comments, a small picture of itself, and
// whatever stands behind its end. A PDF's reader draws by none of it. What says how its colours are to be read is no
// aside and stays. The picture's own bytes stay as they are. Pure: bytes in, bytes out.
const MARKER = 0xff;
const START = 0xd8;
const END = 0xd9;
const SCAN = 0xda;
const COMMENT = 0xfe;
const FIRST_APPLICATION = 0xe0;
const LAST_APPLICATION = 0xef;
const JFIF = 0xe0;
const PROFILE = 0xe2;
const COLOURS = 0xee;
const isRestart = (code: number): boolean => code >= 0xd0 && code <= 0xd7;
/** Codes that stand alone: restarts, and TEM. */
const isAlone = (code: number): boolean => isRestart(code) || code === 0x01;

const startsWith = (bytes: Uint8Array, at: number, text: string): boolean =>
  [...text].every((char, step) => bytes[at + step] === char.charCodeAt(0));

/** Whether a segment is an aside; `at`: where what it says starts. */
function isAside(bytes: Uint8Array, code: number, at: number): boolean {
  if (code === COMMENT) return true;
  if (code < FIRST_APPLICATION || code > LAST_APPLICATION) return false;
  if (code === JFIF) return !startsWith(bytes, at, 'JFIF\0');
  if (code === PROFILE) return !startsWith(bytes, at, 'ICC_PROFILE\0');
  return !(code === COLOURS && startsWith(bytes, at, 'Adobe'));
}

/** Where a scan's packed pixels, from `at`, end: at the first code that is none of theirs. */
function scanEnd(bytes: Uint8Array, at: number): number {
  for (let end = bytes.indexOf(MARKER, at); end >= 0; end = bytes.indexOf(MARKER, end + 1)) {
    const code = bytes[end + 1];
    if (code === undefined) break;
    if (code !== 0x00 && code !== MARKER && !isRestart(code)) return end;
  }
  return bytes.length;
}

/** A JPEG without its asides; the same bytes where it has none, or is not read to its end as a JPEG. */
export function withoutJpegAsides(jpeg: Uint8Array): Uint8Array {
  if (jpeg[0] !== MARKER || jpeg[1] !== START) return jpeg;
  const kept: Uint8Array[] = [];
  let from = 0;
  let at = 2;
  for (;;) {
    if (jpeg[at] !== MARKER) return jpeg;
    while (jpeg[at + 1] === MARKER) at += 1;
    const code = jpeg[at + 1];
    if (code === undefined) return jpeg;
    if (code === END) {
      at += 2;
      break;
    }
    if (isAlone(code)) {
      at += 2;
      continue;
    }
    const next = at + 2 + ((jpeg[at + 2] ?? 0) << 8) + (jpeg[at + 3] ?? 0);
    if (next < at + 4 || next > jpeg.length) return jpeg;
    if (isAside(jpeg, code, at + 4)) {
      kept.push(jpeg.subarray(from, at));
      from = next;
    }
    at = code === SCAN ? scanEnd(jpeg, next) : next;
  }
  // A white byte behind the end, as a stream's writer may leave, is nothing said.
  const isSaid = jpeg.subarray(at).some((byte) => byte !== 0x0a && byte !== 0x0d && byte !== 0);
  if (kept.length === 0 && !isSaid) return jpeg;
  kept.push(jpeg.subarray(from, at));
  const whole = new Uint8Array(kept.reduce((sum, part) => sum + part.length, 0));
  let put = 0;
  for (const part of kept) {
    whole.set(part, put);
    put += part.length;
  }
  return whole;
}
