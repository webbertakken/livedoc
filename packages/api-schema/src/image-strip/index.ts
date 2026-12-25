// The one place where a picture loses what it says of who made it, where and with what
// (docs/specs/009-elements/images.md "What a stored picture holds"). Every door a picture comes in by asks it: the
// gallery's api, a picture kept in this browser, a PDF's pictures and a bug report's. Pure and worker-safe: no picture
// is decoded, so every pixel stays as it was.
import type { AcceptedImageType } from '../image-limits';
import { strippedGif } from './gif';
import { strippedJpeg } from './jpeg';
import { strippedPng } from './png';
import { strippedWebp } from './webp';

export { orientationOf } from './exif-orientation';
export { strippedJpeg };

/**
 * The number of the rule below. A stored picture remembers which rule its bytes passed, so a stricter rule reaches what
 * is stored too: raise it with every change of what is kept or goes.
 */
export const IMAGE_STRIP_RULE = 1;

const STRIPPED: Readonly<
  Record<
    AcceptedImageType,
    (bytes: Uint8Array) => Uint8Array<ArrayBuffer> | null | Promise<Uint8Array<ArrayBuffer> | null>
  >
> = {
  'image/jpeg': strippedJpeg,
  'image/png': strippedPng,
  'image/webp': strippedWebp,
  'image/gif': strippedGif,
};

/** The picture's file with its picture alone; null where the bytes hold no picture of that type that can be read. */
export const strippedImage = async (
  type: AcceptedImageType,
  bytes: Uint8Array,
): Promise<Uint8Array<ArrayBuffer> | null> => STRIPPED[type](bytes);
