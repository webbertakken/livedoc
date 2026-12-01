// A printed page's pictures for its PDF (docs/specs/029-sheets/files-and-print.md "Print", D701): each chart, image
// over cells and picture in a cell as PNG or JPEG bytes the PDF writer takes. An image that prints whole, filling its
// box or kept in proportion in it, is its own file where that is PNG or JPEG; a chart, a cut image or another format
// is drawn on a canvas at `CAPTURE_PICTURE_SCALE` times its printed size, cut to the part that prints. A picture that
// cannot be read is left out and counted.
import { PX_PER_POINT } from '@livedoc/sheets';
import type { LaidOutPicture } from '@livedoc/pdf-documents/laid-out';
import {
  CAPTURE_PICTURE_MAX_PX,
  CAPTURE_PICTURE_SCALE,
  pictureFormat,
} from '@/lib/text-document/print/capture-pictures';
import type { PrintBox, PrintObject } from './print-objects';

/** How many pictures are read and drawn at once (default): a long print's charts never all decode together. */
export const PRINT_PICTURES_AT_ONCE = 4;

/** A decoded picture and its own size in pixels. */
export type DecodedPicture = {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
};

/** What drawing the pictures needs of the browser and the api, injectable for tests. */
export type ObjectDrawing = {
  /** A gallery image's bytes; none when it cannot be read. */
  readonly image: (imageId: string) => Promise<Uint8Array | undefined>;
  readonly decode: (bytes: Uint8Array, type: string) => Promise<DecodedPicture>;
  readonly canvas: (width: number, height: number) => OffscreenCanvas;
};

/** A browser's decoding: the bytes as an image element, which takes SVG as well as rasters. */
export async function decodeInBrowser(bytes: Uint8Array, type: string): Promise<DecodedPicture> {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { source: image, width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const SVG = 'image/svg+xml';

/** The part of `box` (a picture `width` by `height` kept in proportion and centred in it). */
export function containedBox(box: PrintBox, width: number, height: number): PrintBox {
  if (width <= 0 || height <= 0) return box;
  const k = Math.min(box.width / width, box.height / height);
  const w = width * k;
  const h = height * k;
  return { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, width: w, height: h };
}

/** The part two boxes share, or null when none. */
function shared(a: PrintBox, b: PrintBox): PrintBox | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

const covers = (outer: PrintBox, inner: PrintBox) =>
  inner.x >= outer.x - 0.01 &&
  inner.y >= outer.y - 0.01 &&
  inner.x + inner.width <= outer.x + outer.width + 0.01 &&
  inner.y + inner.height <= outer.y + outer.height + 0.01;

/** One object as a picture item, or null when it shows nothing (kept in proportion outside its clip). */
async function objectPicture(
  object: PrintObject,
  drawing: ObjectDrawing,
): Promise<LaidOutPicture | null> {
  const { draw } = object;
  const bytes =
    draw.kind === 'chart' ? new TextEncoder().encode(draw.svg) : await drawing.image(draw.imageId);
  if (!bytes) throw new Error('the picture did not load');
  const format = draw.kind === 'chart' ? null : pictureFormat(bytes);
  const type = draw.kind === 'chart' ? SVG : format ? `image/${format}` : '';
  let picture: DecodedPicture | null = null;
  let whole = object.box;
  if (draw.kind === 'image' && draw.fit === 'contain') {
    picture = await drawing.decode(bytes, type);
    whole = containedBox(object.box, picture.width, picture.height);
  }
  if (format && covers(object.clip, whole)) return { kind: 'picture', ...whole, bytes, format };
  const part = shared(whole, object.clip);
  if (!part) return null;
  picture ??= await drawing.decode(bytes, type);
  const px = PX_PER_POINT;
  const scale = Math.min(
    CAPTURE_PICTURE_SCALE,
    CAPTURE_PICTURE_MAX_PX / Math.max(part.width * px, part.height * px, 1),
  );
  const k = px * scale;
  const canvas = drawing.canvas(
    Math.max(1, Math.ceil(part.width * k)),
    Math.max(1, Math.ceil(part.height * k)),
  );
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  context.drawImage(
    picture.source,
    (whole.x - part.x) * k,
    (whole.y - part.y) * k,
    whole.width * k,
    whole.height * k,
  );
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return {
    kind: 'picture',
    ...part,
    bytes: new Uint8Array(await blob.arrayBuffer()),
    format: 'png',
  };
}

/**
 * Every object's picture item, in order, a picture that cannot be read or drawn left out (null); and how many were
 * left out. At most `PRINT_PICTURES_AT_ONCE` are read and drawn at a time.
 */
export async function objectPictures(
  objects: readonly PrintObject[],
  drawing: ObjectDrawing,
): Promise<{ pictures: (LaidOutPicture | null)[]; leftOut: number }> {
  const pictures: (LaidOutPicture | null)[] = objects.map(() => null);
  let leftOut = 0;
  let next = 0;
  const worker = async () => {
    while (next < objects.length) {
      const at = next++;
      try {
        pictures[at] = await objectPicture(objects[at]!, drawing);
      } catch {
        leftOut++;
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(PRINT_PICTURES_AT_ONCE, objects.length) }, worker),
  );
  return { pictures, leftOut };
}
