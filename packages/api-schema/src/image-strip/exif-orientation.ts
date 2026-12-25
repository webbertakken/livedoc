// The one thing a picture's Exif says that decides how it is drawn: which way up it lies
// (docs/specs/009-elements/images.md "What a stored picture holds"). Read out of the camera's block, and written as a
// block that holds nothing else.
import { asciiBytes, tag, u16be, u16le, u32be, u32le } from '../image-bytes';

const ORIENTATION_TAG = 0x0112;
/** The orientation of a picture that stands as its pixels do. */
export const UPRIGHT = 1;
/** An entry of a TIFF directory: its tag, type, count and value. */
const ENTRY_BYTES = 12;

/** The orientation a TIFF block names, 1 to 8; 1 (upright) where it names none that can be read. */
export function orientationOf(tiff: Uint8Array): number {
  const big = tag(tiff, 0, 'MM');
  if (!big && !tag(tiff, 0, 'II')) return UPRIGHT;
  const u16 = big ? u16be : u16le;
  const directory = (big ? u32be : u32le)(tiff, 4);
  if (!(directory + 2 <= tiff.length)) return UPRIGHT;
  const entries = u16(tiff, directory);
  for (let n = 0; n < entries; n += 1) {
    const at = directory + 2 + n * ENTRY_BYTES;
    if (at + ENTRY_BYTES > tiff.length) return UPRIGHT;
    if (u16(tiff, at) !== ORIENTATION_TAG) continue;
    const said = u16(tiff, at + 8);
    return said >= 1 && said <= 8 ? said : UPRIGHT;
  }
  return UPRIGHT;
}

/** A TIFF block that says how the picture lies and nothing else; null for one that lies upright. */
export const orientationOnly = (tiff: Uint8Array): number[] | null => {
  const orientation = orientationOf(tiff);
  if (orientation === UPRIGHT) return null;
  // One directory at 8, with one entry: the orientation, one SHORT.
  const directory = [0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];
  return [...asciiBytes('MM'), 0, 0x2a, 0, 0, 0, 8, ...directory];
};
