// A snapshot the server left to the browser (docs/specs/006-document/document-snapshots.md "Where the server leaves it
// to the browser"), drawn once into a bitmap: shown as the SVG it is, it would be laid out and painted anew for every box that shows
// it. Drawing one holds the main thread, so they are drawn one at a time while the page is idle, a large one, which
// someone waits for, before the small ones.
import { markup } from '@livedoc/icons/markup-tag';
import {
  pictureFit,
  scalableSnapshotSvg,
  THUMBNAIL_SIDE_PX,
  type ThumbnailSize,
} from '@livedoc/api-schema';

/** The longest a drawing waits for the page to be idle. */
const IDLE_TIMEOUT_MS = 500;

const waiting: Record<ThumbnailSize, (() => Promise<void>)[]> = { large: [], small: [] };
let working = false;

const idle = () =>
  new Promise<void>((resolve) => {
    if (typeof window.requestIdleCallback === 'function')
      window.requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT_MS });
    else setTimeout(resolve, 0);
  });

async function work(): Promise<void> {
  if (working) return;
  working = true;
  while (waiting.large.length + waiting.small.length > 0) {
    await idle();
    await (waiting.large.shift() ?? waiting.small.shift())?.();
  }
  working = false;
}

/** The drawing as a PNG no larger than `size`; null where this browser cannot draw it. */
export function snapshotBitmap(svg: string, size: ThumbnailSize): Promise<Blob | null> {
  return new Promise((resolve) => {
    waiting[size].push(() =>
      draw(svg, size).then(resolve, (error: unknown) => {
        console.warn(`[thumbnail] bitmap failed size=${size} length=${svg.length}`, error);
        resolve(null);
      }),
    );
    void work();
  });
}

async function draw(svg: string, size: ThumbnailSize): Promise<Blob | null> {
  const fit = pictureFit(svg, size);
  if (!fit) return null;
  // Its root says the size it is drawn at, so every browser paints the vector at that size, never one scaled after.
  const sized = scalableSnapshotSvg(svg).replace(
    '<svg',
    markup`<svg width="${fit.width}" height="${fit.height}"`,
  );
  const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
  const canvas = document.createElement('canvas');
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    canvas.width = fit.width;
    canvas.height = fit.height;
    canvas.getContext('2d')!.drawImage(image, 0, 0, fit.width, fit.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** The size a box `wide` CSS px across asks for on this screen. */
export const thumbnailSizeFor = (wide: number): ThumbnailSize =>
  wide * window.devicePixelRatio > THUMBNAIL_SIDE_PX.small ? 'large' : 'small';
