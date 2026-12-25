// A JPEG with its picture alone (docs/specs/009-elements/images.md "What a stored picture holds"). What draws it (its
// tables, frames and scans) is copied byte for byte; everything a camera adds goes, and everything behind its end: a
// motion photo's film, a second whole picture, a phone's own trailer. Three small things decide how the picture is
// drawn, and are written anew without what else they held: JFIF's density, the colour profile, Adobe's colour
// transform. Which way up a camera noted that it lies goes too: whoever can draw turns the pixels first
// (`jpegOrientation`), so a stored picture stands as it is seen in every file it goes on in.
import {
  asciiBytes,
  byteWriter,
  type ByteWriter,
  joined,
  tag,
  u16be,
  u16beBytes,
} from '../image-bytes';
import { orientationOf, UPRIGHT } from './exif-orientation';
import { colourProfileOnly } from './icc-profile';

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const DRI = 0xdd;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;

/** The tables and frames that draw a picture: C0 to CF but for C8 (reserved), and DB to DF. */
const drawsPicture = (marker: number): boolean =>
  (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc8) || (marker >= 0xdb && marker <= 0xdf);

const isRestart = (code: number): boolean => code >= 0xd0 && code <= 0xd7;

/** The first code that names a segment; what lies below it is no marker of a picture. */
const FIRST_SEGMENT = 0xc0;

const EXIF = 'Exif\0\0';
const ICC = 'ICC_PROFILE\0';
/** The profile's name, its part's number and how many there are. */
const ICC_HEAD_BYTES = ICC.length + 2;
/** One byte counts a profile's parts: with more there is none. */
const ICC_MOST_PARTS = 0xff;
/** The most a segment holds besides its two bytes of length. */
const SEGMENT_BYTES = 0xffff - 2;

const segment = (marker: number, data: Uint8Array | readonly number[]): Uint8Array =>
  joined([[0xff, marker, ...u16beBytes(data.length + 2)], data]);

/**
 * Where the scan that begins at `from` ends, as decoders end it: at the first marker after it, or where the file does.
 * One with `restarts` reads past a broken byte to the restart after it; one without stops drawing there.
 */
function scanEnd(bytes: Uint8Array, from: number, restarts: boolean): number {
  let at = bytes.indexOf(0xff, from);
  while (at >= 0 && at + 1 < bytes.length) {
    const code = bytes[at + 1]!;
    const inside = code === 0 || isRestart(code) || (restarts && code < FIRST_SEGMENT);
    // A second FF may begin a marker itself.
    if (!inside && code !== 0xff) return at;
    at = bytes.indexOf(0xff, inside ? at + 2 : at + 1);
  }
  return bytes.length;
}

type Found = {
  /** What draws the picture, in the order it came. */
  readonly drawing: ByteWriter;
  /** The segments written anew, by what they are. */
  jfif?: Uint8Array;
  exif?: Uint8Array;
  adobe?: Uint8Array;
  readonly profile: Uint8Array[];
};

function keepSaid(found: Found, marker: number, data: Uint8Array): void {
  if (marker === APP0 && tag(data, 0, 'JFIF\0') && data.length >= 12) found.jfif ??= data;
  else if (marker === APP1 && tag(data, 0, EXIF)) found.exif ??= data.subarray(EXIF.length);
  else if (marker === APP2 && tag(data, 0, ICC) && found.profile.length <= ICC_MOST_PARTS)
    found.profile.push(data);
  else if (marker === APP14 && tag(data, 0, 'Adobe') && data.length >= 12) found.adobe ??= data;
}

/** The picture's parts up to its end; null where what stands before its first scan cannot be read. */
function readPicture(bytes: Uint8Array): Found | null {
  const found: Found = { drawing: byteWriter(bytes.length), profile: [] };
  // Before the first scan a fault means there is no picture; after it, the picture ends there, as it is drawn.
  let scanned = false;
  let restarts = false;
  let at = 2;
  while (bytes[at] === 0xff) {
    while (bytes[at] === 0xff) at += 1;
    const marker = bytes[at];
    at += 1;
    if (marker === undefined || marker < FIRST_SEGMENT || marker === SOI || marker === EOI) break;
    if (isRestart(marker)) continue;
    const length = u16be(bytes, at);
    const end = at + length;
    if (length < 2 || end > bytes.length) break;
    if (marker === SOS) {
      at = scanEnd(bytes, end, restarts);
      found.drawing.put([0xff, SOS], bytes.subarray(end - length, at));
      scanned = true;
      continue;
    }
    const data = bytes.subarray(at + 2, end);
    if (marker === DRI) restarts = u16be(data, 0) > 0;
    if (drawsPicture(marker)) found.drawing.put([0xff, marker], bytes.subarray(end - length, end));
    else if (!scanned) keepSaid(found, marker, data);
    at = end;
  }
  return scanned ? found : null;
}

/** The colour profile's parts put together, stripped, and cut into segments again; none where a part is missing. */
function profileSegments(parts: readonly Uint8Array[]): Uint8Array[] {
  const ordered = [...parts].sort((a, b) => a[ICC.length]! - b[ICC.length]!);
  const whole = ordered.every(
    (part, n) => part[ICC.length] === n + 1 && part[ICC.length + 1] === parts.length,
  );
  if (!whole) return [];
  const profile = colourProfileOnly(joined(ordered.map((part) => part.subarray(ICC_HEAD_BYTES))));
  if (!profile) return [];
  const most = SEGMENT_BYTES - ICC_HEAD_BYTES;
  const count = Math.ceil(profile.length / most);
  return Array.from({ length: count }, (_, n) =>
    segment(
      APP2,
      joined([asciiBytes(ICC), [n + 1, count], profile.subarray(n * most, (n + 1) * most)]),
    ),
  );
}

/** Which way up a photo lies, 1 to 8, as its camera noted it; 1 (upright) where it notes nothing. */
export function jpegOrientation(bytes: Uint8Array): number {
  const exif = readPicture(bytes)?.exif;
  return exif ? orientationOf(exif) : UPRIGHT;
}

/**
 * The JPEG with its picture alone, or null where it holds none that can be read. A picture cut off in the middle of
 * its scan is kept as far as it goes, and ended.
 */
export function strippedJpeg(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  const found = readPicture(bytes);
  if (!found) return null;
  return joined([
    [0xff, SOI],
    // Its version and density; the small picture that may follow them goes.
    ...(found.jfif ? [segment(APP0, joined([found.jfif.subarray(0, 12), [0, 0]]))] : []),
    ...(found.profile.length ? profileSegments(found.profile) : []),
    ...(found.adobe ? [segment(APP14, found.adobe.subarray(0, 12))] : []),
    found.drawing.written(),
    [0xff, EOI],
  ]);
}
