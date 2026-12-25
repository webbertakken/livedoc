// A picture somebody adds, made what is kept of it (docs/specs/009-elements/images.md "What a stored picture holds").
// Nothing but the picture is kept, so not its camera's note of the way up either: a photo that only this note turns
// upright is drawn upright first, and stands as it is seen on the screen and in every file it goes on in.
import {
  jpegOrientation,
  sniffImageType,
  strippedImage,
  type AcceptedImageType,
} from '@livedoc/api-schema';
import { browserImageCodec } from './import-images/browser-codec';
import type { ImageCodec } from './import-images/types';

const UPRIGHT = 1;
/** (default) The most pixels one is drawn at: a phone's canvas takes no more (4,096 a side in Safari on iOS). */
export const UPRIGHT_PHOTO_MAX_PIXELS = 4096 * 4096;
/** (default) The quality it is written at. */
export const UPRIGHT_PHOTO_QUALITY = 0.92;

/** Whether only its camera's note turns a picture upright. */
export const liesTurned = (bytes: Uint8Array): boolean => jpegOrientation(bytes) !== UPRIGHT;

/** The file, or where its photo lies turned, that photo drawn upright; the file too where the browser cannot draw it. */
export async function uprightPhoto(
  file: File,
  codec: ImageCodec = browserImageCodec,
): Promise<File> {
  if (!liesTurned(new Uint8Array(await file.arrayBuffer()))) return file;
  const read = await codec.decode(file, file.type);
  if (!read) return file;
  try {
    const scale = Math.min(1, Math.sqrt(UPRIGHT_PHOTO_MAX_PIXELS / (read.width * read.height)));
    const drawn = await codec.encode(
      read,
      Math.floor(read.width * scale),
      Math.floor(read.height * scale),
      'image/jpeg',
      UPRIGHT_PHOTO_QUALITY,
    );
    if (drawn) return new File([drawn], file.name, { type: 'image/jpeg' });
    console.warn('[images] upright.not-drawn', { width: read.width, height: read.height });
    return file;
  } finally {
    read.close();
  }
}

/**
 * What a document itself keeps of a file: its picture alone, as the gallery keeps one (docs/specs/009-elements/images.md
 * "What a stored picture holds"), since the document may be exported or synced later. Null where the file holds none.
 */
export async function pictureAlone(
  file: File,
): Promise<{ type: AcceptedImageType; bytes: Uint8Array<ArrayBuffer> } | null> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  const picture = type && (await strippedImage(type, bytes));
  return picture ? { type, bytes: picture } : null;
}
