// The picture of a document an Explorer surface shows (docs/specs/006-document/document-snapshots.md "Pictures"): the
// snapshot in the viewer's half as a bitmap, drawn once for each save and kept in R2 beside it. What the server's renderer
// would draw wrong is answered as the SVG, for the browser to draw.
import {
  svgBackgroundColor,
  THUMBNAIL_BACKGROUND_HEADER,
  type ThumbnailSize,
} from '@livedoc/api-schema';
import type { Appearance } from '@livedoc/document';
import { thumbnailPictureKey } from './db/snapshot-keys';
import { documentImageSvg } from './document-image';
import { pngImage, svgImage } from './responses';
import { getDocumentThumbnailSvg, type ThumbnailOptions, type ThumbnailSubject } from './thumbnail';
import { thumbnailPng } from './thumbnail-png';
import type { DocumentEnv } from './types';

export type Thumbnail =
  { png: Uint8Array | ReadableStream; background: string | null } | { svg: string };

/**
 * How long a document rests after a save before its room draws a picture: drawing holds the room's one thread, up to most
 * of a second for a large board, and people may be writing in it. Safe range: 5 to 60 seconds.
 */
export const RESTED_MS = 10_000;

const SAVED_AT = 'savedAt';
const BACKGROUND = 'background';

/** What the thumbnail route answers: a picture of the size asked for, or the drawing; null for nothing to show. */
export async function documentThumbnail(
  env: DocumentEnv,
  liveDoc: ThumbnailSubject,
  { tabId, size, ...opts }: ThumbnailOptions & { tabId: string | null; size: ThumbnailSize | null },
): Promise<Thumbnail | null> {
  const { appearance } = opts;
  // A tab-scoped visitor's tab has no snapshot of its own to keep a picture beside.
  if (size && appearance && tabId === null)
    return firstTabPicture(env, liveDoc, size, { ...opts, appearance });
  const svg = await documentImageSvg(env, liveDoc, tabId, opts);
  return svg === null ? null : { svg };
}

async function firstTabPicture(
  env: DocumentEnv,
  liveDoc: ThumbnailSubject,
  size: ThumbnailSize,
  opts: ThumbnailOptions & { appearance: Appearance },
): Promise<Thumbnail | null> {
  const images = env.IMAGES;
  if (!images) return null;
  const key = thumbnailPictureKey(liveDoc.id, opts.appearance, size);
  const kept = await images.get(key);
  if (kept && Number(kept.customMetadata?.[SAVED_AT]) >= liveDoc.savedAt)
    return { png: kept.body, background: kept.customMetadata?.[BACKGROUND] || null };

  const svg = await getDocumentThumbnailSvg(env, liveDoc, opts);
  if (svg === null) return null;
  const about = { documentId: liveDoc.id, size, length: svg.length };
  if (Date.now() - liveDoc.savedAt < RESTED_MS) {
    console.info('[thumbnail] left to the browser, just saved', about);
    return { svg };
  }
  const png = await thumbnailPng(svg, size).catch((error: unknown) => {
    console.warn('[thumbnail] picture failed', { ...about, error: String(error) });
    return null;
  });
  if (png === null) {
    console.info('[thumbnail] left to the browser', about);
    return { svg };
  }
  console.info('[thumbnail] picture drawn', { ...about, bytes: png.byteLength });
  const background = svgBackgroundColor(svg);
  const write = images
    .put(key, png, {
      httpMetadata: { contentType: 'image/png' },
      customMetadata: { [SAVED_AT]: String(liveDoc.savedAt), [BACKGROUND]: background ?? '' },
    })
    .catch((error: unknown) => {
      // The picture is still returned; the next read draws it again.
      console.warn('[thumbnail] picture write failed', { ...about, error: String(error) });
    });
  if (opts.defer) opts.defer(write);
  else await write;
  return { png, background };
}

/** A colour as a header may carry it: a name or a hex, never a gradient's url or anything longer. */
const HEADER_COLOUR = /^#?[\w]{1,32}$/;

export function thumbnailResponse(picture: Thumbnail, cacheControl: string): Response {
  if ('svg' in picture) return svgImage(picture.svg, cacheControl);
  const response = pngImage(picture.png, cacheControl);
  if (picture.background && HEADER_COLOUR.test(picture.background))
    response.headers.set(THUMBNAIL_BACKGROUND_HEADER, picture.background);
  return response;
}
