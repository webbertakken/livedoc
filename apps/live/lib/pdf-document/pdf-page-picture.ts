// A picture added to a PDF page, as it is kept (docs/specs/035-pdf-documents/objects.md "Pictures"): made in the
// browser, never on the servers. A PNG or a JPEG in its own bytes, the picture alone of them (own-picture.ts); a GIF (its first frame), a WebP, an AVIF or an SVG drawn
// into a PNG, held to PDF_PICTURE_MAX_SIDE_PX on its longer side. One past PDF_PICTURE_MAX_BYTES is drawn smaller only
// when asked, as a PNG for a PNG and a JPEG for a JPEG, never silently. Then held for the document by its key before
// a change names it. The drawing is the browser's, handed in, so what is decided here is tested without one.
import { blobKeyOf } from '@livedoc/document';
import {
  PDF_PICTURE_MAX_BYTES,
  PDF_PICTURE_MAX_SIDE_PX,
  type StampPicture,
  type StampPictureType,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import {
  drawnToFit,
  heldSize,
  sniffPicture,
  type DrawnSource,
  type PictureDrawing,
} from './custom-stamp-picture';
import { ownPictureBytes } from './own-picture';
import { pictureSendRefusal, type FieldPictureSend } from './pdf-field-picture';

/** What a person sees when a picture is not added, by why (objects.md "Errors"). */
export const PAGE_PICTURE_COPY = {
  unreadable: 'That picture couldn’t be read. Choose a PNG, JPEG, GIF, WebP, AVIF or SVG.',
  too_large: 'That picture is too large. Choose a smaller one.',
  files_full: 'Your files are full. Free some space, then try again.',
  failed: 'That picture couldn’t be added. Try again.',
} as const;

/** Asked of a picture past PDF_PICTURE_MAX_BYTES before it is drawn smaller (objects.md "Errors"). */
export const PAGE_PICTURE_LARGER = {
  title: 'Add it smaller?',
  message: 'This picture is too large to add as it is. Add it smaller?',
  confirm: 'Scale down',
} as const;

export type PagePictureRefusal = keyof typeof PAGE_PICTURE_COPY;

/** The files a page's picture is chosen from, as the browser's file picker offers them. */
export const PAGE_PICTURE_ACCEPT =
  'image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml';

export type PagePictureKept =
  | { readonly ok: true; readonly picture: StampPicture; readonly bytes: number }
  | { readonly ok: false; readonly reason: PagePictureRefusal }
  /** Past PDF_PICTURE_MAX_BYTES: kept only once the person asks for it smaller. */
  | { readonly ok: false; readonly reason: 'larger' };

const startsWith = (bytes: Uint8Array, text: string, at = 0): boolean =>
  [...text].every((character, n) => bytes[at + n] === character.charCodeAt(0));

/** What the bytes are as a page's picture: by how they begin, an SVG by its opening tag; null otherwise. */
export function sniffPagePicture(bytes: Uint8Array): DrawnSource | null {
  if (startsWith(bytes, 'GIF87a') || startsWith(bytes, 'GIF89a')) return 'gif';
  if (startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8)) return 'webp';
  if (
    startsWith(bytes, 'ftyp', 4) &&
    (startsWith(bytes, 'avif', 8) || startsWith(bytes, 'avis', 8))
  )
    return 'avif';
  const source = sniffPicture(bytes);
  return source === 'pdf' ? null : source;
}

/**
 * The picture a chosen file keeps on a page; `smaller` once the person asked for one past PDF_PICTURE_MAX_BYTES drawn
 * smaller. Refused `unreadable` where it is no picture the browser reads, `larger` where it is too large and was not
 * asked smaller, `too_large` where no smaller drawing fits.
 */
export async function keepPagePicture<Held>(
  bytes: Uint8Array<ArrayBuffer>,
  drawing: PictureDrawing<Held>,
  smaller = false,
): Promise<
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer>; readonly picture: Kept }
  | { readonly ok: false; readonly reason: 'unreadable' | 'too_large' | 'larger' }
> {
  const source = sniffPagePicture(bytes);
  const read = source ? await drawing.read(bytes, source) : null;
  if (!source || !read) return { ok: false, reason: 'unreadable' };
  const type: StampPictureType = source === 'jpeg' ? 'jpeg' : 'png';
  const own = await ownPictureBytes(source, bytes);
  const size = heldSize(read, PDF_PICTURE_MAX_SIDE_PX);
  if (own && own.byteLength <= PDF_PICTURE_MAX_BYTES && size.width === read.width)
    return { ok: true, bytes: own, picture: { type, width: read.width, height: read.height } };
  if (!own) {
    const drawn = await drawing.encode(read.held, size, type);
    if (drawn.byteLength <= PDF_PICTURE_MAX_BYTES)
      return { ok: true, bytes: drawn, picture: { type, ...size } };
  }
  if (!smaller) return { ok: false, reason: 'larger' };
  const fit = await drawnToFit(drawing, read.held, size, type, PDF_PICTURE_MAX_BYTES);
  if (!fit) return { ok: false, reason: 'too_large' };
  return { ok: true, bytes: fit.bytes, picture: { type, ...fit.size } };
}

/** A kept picture's form and size in pixels, before its key. */
type Kept = { readonly type: StampPictureType; readonly width: number; readonly height: number };

/** A chosen file kept and sent by `send` for the open document; or why it was not, logged. */
export async function addPagePicture<Held>(
  bytes: Uint8Array<ArrayBuffer>,
  drawing: PictureDrawing<Held>,
  send: FieldPictureSend,
  smaller = false,
): Promise<PagePictureKept> {
  const kept = await keepPagePicture(bytes, drawing, smaller);
  if (!kept.ok) {
    if (kept.reason !== 'larger') debugLog(`[pdf] picture-refused reason=${kept.reason}`);
    return kept;
  }
  return sendPagePicture(kept, send);
}

/** A picture kept as a page's sent by `send` for the open document, under its key; or why it was not, logged. */
export async function sendPagePicture(
  kept: { readonly bytes: Uint8Array<ArrayBuffer>; readonly picture: Kept },
  send: FieldPictureSend,
): Promise<PagePictureKept> {
  try {
    const key = await blobKeyOf(kept.bytes);
    await send(key, kept.bytes);
    debugLog(`[pdf] picture-added bytes=${kept.bytes.byteLength} type=${kept.picture.type}`);
    return { ok: true, picture: { key, ...kept.picture }, bytes: kept.bytes.byteLength };
  } catch (error) {
    const reason = pictureSendRefusal(error);
    debugLog(`[pdf] picture-refused reason=${reason}`, String(error));
    return { ok: false, reason };
  }
}
