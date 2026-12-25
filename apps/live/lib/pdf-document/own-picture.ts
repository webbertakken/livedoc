// A PNG or a JPEG as a PDF may hold it (docs/specs/035-pdf-documents/objects.md "Pictures"): its own bytes with the
// picture alone (docs/specs/009-elements/images.md "What a stored picture holds"), so a photo's place, its camera and
// the film behind it never go into a file somebody sends on. A PDF draws a photo's pixels as they lie, so one that only
// its camera's note turns upright is drawn upright instead.
import { jpegOrientation, strippedImage } from '@livedoc/api-schema';
import type { DrawnSource } from './custom-stamp-picture';

const UPRIGHT = 1;

/** The bytes to keep of a picture; null where it must be drawn: in another form, or a photo that lies turned. */
export async function ownPictureBytes(
  source: DrawnSource,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (source === 'png') return strippedImage('image/png', bytes);
  if (source !== 'jpeg' || jpegOrientation(bytes) !== UPRIGHT) return null;
  return strippedImage('image/jpeg', bytes);
}
