// The picture of a document an Explorer surface shows (docs/specs/006-document/document-snapshots.md "Pictures"): a
// bitmap in one of two sizes, which the api draws and the live app asks for and, where the api cannot, draws itself.

import { openingTag } from './recent-diagrams';

/** The longer side of each size, in px: a row or a tile on a sharp screen, and a preview that fills a pane. */
export const THUMBNAIL_SIDE_PX = { small: 480, large: 1600 } as const;

export type ThumbnailSize = keyof typeof THUMBNAIL_SIDE_PX;

export const isThumbnailSize = (value: string): value is ThumbnailSize =>
  Object.hasOwn(THUMBNAIL_SIDE_PX, value);

/** The drawing's own background, which the letterbox around its picture wears. */
export const THUMBNAIL_BACKGROUND_HEADER = 'X-Thumbnail-Background';

/** How far a small drawing grows, so one box never becomes a blown-up blob; its picture's box scales it from there. */
export const PICTURE_MAX_UPSCALE = 2;

/** A side the drawing's root names, in its own units; NaN when it names none. */
const sideOf = (root: string, name: 'width' | 'height') =>
  Number(new RegExp(`\\s${name}="([\\d.]+)"`).exec(root)?.[1]);

/** How a snapshot's drawing fits a picture of one size, on the server or in the browser; null when it names no size. */
export function pictureFit(
  svg: string,
  size: ThumbnailSize,
): { scale: number; width: number; height: number } | null {
  // The root's own tag, cut out first, so what is read never grows with the drawing.
  const root = openingTag(svg, '<svg') ?? '';
  const [width, height] = [sideOf(root, 'width'), sideOf(root, 'height')];
  if (!(width > 0 && height > 0)) return null;
  const scale = Math.min(PICTURE_MAX_UPSCALE, THUMBNAIL_SIDE_PX[size] / Math.max(width, height));
  const drawn = (side: number) => Math.max(1, Math.round(side * scale));
  return { scale, width: drawn(width), height: drawn(height) };
}
