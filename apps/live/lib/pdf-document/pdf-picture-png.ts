// A picture's pixels as a PNG, drawn by the browser (docs/specs/035-pdf-documents/objects.md "Pictures": Save
// picture; "Arranging": What travels): a picture of the file's own that is no JPEG, saved or copied as a PNG.
import type { PagePictureBytes } from '@livedoc/pdf-documents';

/** A PNG of a picture's pixels; throws where the browser does not encode it. */
export async function pngOf(
  picture: Extract<PagePictureBytes, { type: 'rgba' }>,
): Promise<Uint8Array<ArrayBuffer>> {
  const canvas = document.createElement('canvas');
  canvas.width = picture.width;
  canvas.height = picture.height;
  canvas
    .getContext('2d')
    ?.putImageData(
      new ImageData(new Uint8ClampedArray(picture.pixels), picture.width, picture.height),
      0,
      0,
    );
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('the picture could not be encoded');
  return new Uint8Array(await blob.arrayBuffer());
}
