// Image gallery calls (docs/specs/009-elements/images.md): list, upload, delete, usage index, and
// the authenticated blob-URL fetch for rendering.
import type { ImageSummary } from '@livedoc/api-schema';
import { dedupeInFlight } from '../dedupe';
import {
  API_BASE,
  apiDelete,
  apiHeaders,
  expectOk,
  apiFetch,
  getWorkbenchConfinement,
} from './core';
import { reportServerError } from './error-report';
import { blobToDataUrl } from '@/lib/blob-data-url';
import { cachedDisplayCopy, displayEdge, releaseShownUrl, shownUrl } from '@/lib/image-display';

// Listing the owner's gallery. Returns null when the server reports
// 503 (R2 not provisioned on this deployment), letting the picker
// hide the gallery tab + the palette hide its Image entry without
// throwing through an error boundary. Other failures still throw.
//
// Deduped: when the editor mounts, both the Current Tab "Images"
// accordion and the lazy ImagePicker (if the user opens it
// immediately) fire this. React Strict Mode in dev doubles every
// effect on top. Without dedup that's 2 to 4 concurrent fetches
// for the same gallery; with it, the second+ callers receive the
// in-flight promise the first one started.
async function _apiListImages(ownerId: string): Promise<ImageSummary[] | null> {
  const res = await apiFetch(`${API_BASE}/images`, {
    headers: await apiHeaders(ownerId),
  });
  await reportServerError(res, 'list images');
  if (res.status === 503) return null;
  return expectOk<{ images: ImageSummary[] }>(res, 'list images').then((b) => b.images);
}
export const apiListImages = dedupeInFlight(_apiListImages, (ownerId) => ownerId);

// Upload bytes + index in the gallery. `sha256` and dimensions are
// computed client-side (the picker reads the file into an
// ArrayBuffer, calls crypto.subtle.digest, and decodes width/height
// via a transient <img>); the server independently re-verifies the
// SHA so a forged header can't poison the dedupe key. Returns the
// dedupe flag so the picker can flash "Already in your gallery"
// when the bytes had been uploaded before.
export async function apiUploadImage(
  ownerId: string,
  file: {
    bytes: ArrayBuffer;
    contentType: string;
    sha256: string;
    width: number;
    height: number;
    originalName?: string;
  },
): Promise<{ image: ImageSummary; deduped: boolean }> {
  const headers = new Headers(await apiHeaders(ownerId));
  headers.set('Content-Type', file.contentType);
  headers.set('Content-Length', String(file.bytes.byteLength));
  headers.set('X-Image-Sha256', file.sha256);
  headers.set('X-Image-Width', String(file.width));
  headers.set('X-Image-Height', String(file.height));
  // Percent-encoded: a header holds Latin-1 only, and Headers.set throws on anything past it (a macOS
  // screenshot's narrow space before AM / PM, a Japanese or emoji name), failing the whole upload.
  if (file.originalName)
    headers.set('X-Image-Original-Name', encodeURIComponent(file.originalName));
  const res = await apiFetch(`${API_BASE}/images`, {
    method: 'POST',
    headers,
    body: file.bytes,
  });
  // Goes through the shared `expectOk` like every other call, instead
  // of the bespoke status-string concat this used to do. On failure it
  // throws `ApiError` carrying the worker's `error` token (`gallery_full`,
  // `unsupported_type`, `file_too_large`, …) so the caller can map it to
  // a friendly message rather than show a raw status.
  return expectOk<{ image: ImageSummary; deduped: boolean }>(res, 'upload image');
}

export async function apiDeleteImage(ownerId: string, imageId: string): Promise<void> {
  return apiDelete(`${API_BASE}/images/${encodeURIComponent(imageId)}`, ownerId, {
    action: 'delete image',
    allow404: false,
  });
}

// Inverse-index of which documents reference each owned image.
// Backs the Explorer Image Gallery's "Used in" badge. Images that
// aren't placed on any canvas yet are absent from the map (treat a
// missing key as "0 uses, safe to delete"). 503 collapses to an
// empty map so a self-host without R2 still renders an empty
// gallery rather than a hard error.
//
// Deduped alongside apiListImages: the GalleryPane fires both in a
// Promise.all on mount, and React Strict Mode doubles the effect.
// The endpoint does a full join + JSON parse per call on the
// server, so squashing concurrent identical fetches matters even
// more than for the cheap list endpoint.
async function _apiImageUsage(
  ownerId: string,
): Promise<Record<string, { id: string; name: string }[]>> {
  const res = await apiFetch(`${API_BASE}/images/usage`, {
    headers: await apiHeaders(ownerId),
  });
  await reportServerError(res, 'image usage');
  if (res.status === 503) return {};
  return expectOk<{ usage: Record<string, { id: string; name: string }[]> }>(
    res,
    'image usage',
  ).then((b) => b.usage);
}
export const apiImageUsage = dedupeInFlight(_apiImageUsage, (ownerId) => ownerId);

// Fetch the bytes of one image (authenticated) and return a blob
// URL the caller can stick on an `<img>`. The caller gives it back with
// releaseImageBlobUrl when the element unmounts (the URL is shared by
// every view of the same picture, so it is never revoked directly).
// Native `<img>` can't send auth headers, so the fetch-then-blob
// dance is the way every read gets owner / share auth without
// exposing the bytes publicly. Returns null on 404 / 403 / 503 so
// the renderer can show a broken-image placeholder.
// The bytes are the picture as shown (image-display.ts): no larger than `maxEdge` on its longest side,
// this device's display size by default, made once and shared by every view of the same picture.
// Exports read the original (apiFetchImageDataUrl).
export async function apiFetchImageBlobUrl(
  ownerId: string,
  imageId: string,
  opts: { documentId?: string; shareCode?: string | null; maxEdge?: number } = {},
): Promise<string | null> {
  const key = [ownerId, imageId, opts.documentId ?? '', opts.shareCode ?? ''].join('\0');
  const blob = await cachedDisplayCopy(key, opts.maxEdge ?? displayEdge(), async () => {
    const res = await fetchImage(ownerId, imageId, opts);
    return res ? res.blob() : null;
  });
  return blob ? shownUrl(blob) : null;
}

/** Gives back a URL apiFetchImageBlobUrl handed out. */
export const releaseImageBlobUrl = releaseShownUrl;

// Same authenticated fetch, but as a base64 `data:` URL rather than a blob
// URL. Used by the tab exporters (PNG / SVG / PDF): a data URL stays valid
// when the SVG is downloaded and saved elsewhere (a blob URL would dangle),
// and decodes onto the export canvas without tainting it (same-origin bytes).
// Returns null on 404 / 403 / 503 so the export falls back to a placeholder.
export async function apiFetchImageDataUrl(
  ownerId: string,
  imageId: string,
  opts: { documentId?: string; shareCode?: string | null } = {},
): Promise<string | null> {
  const res = await fetchImage(ownerId, imageId, opts);
  if (!res) return null;
  return blobToDataUrl(await res.blob());
}

/** One image's original bytes, as a file written here holds them; none on 404 / 403 / 503. */
export async function apiFetchImageBytes(
  ownerId: string,
  imageId: string,
  opts: { documentId?: string; shareCode?: string | null } = {},
): Promise<Uint8Array | undefined> {
  const res = await fetchImage(ownerId, imageId, opts);
  return res ? new Uint8Array(await res.arrayBuffer()) : undefined;
}

// Shared authenticated GET for one image's bytes. Returns the ok Response, or
// null on any non-ok status (the callers map that to a broken / placeholder
// state). Native `<img src>` can't send auth headers, so every read goes
// through this fetch.
async function fetchImage(
  ownerId: string,
  imageId: string,
  opts: { documentId?: string; shareCode?: string | null },
): Promise<Response | null> {
  const params = new URLSearchParams();
  // A workbench session reads images by its own document's path only (no owner shortcut).
  const documentId = getWorkbenchConfinement()?.documentId ?? opts.documentId;
  if (documentId) params.set('d', documentId);
  const url = `${API_BASE}/images/${encodeURIComponent(imageId)}${
    params.toString() ? `?${params.toString()}` : ''
  }`;
  const headers = new Headers(await apiHeaders(ownerId, { share: opts.shareCode ?? null }));
  const res = await apiFetch(url, { headers });
  await reportServerError(res, 'read image');
  return res.ok ? res : null;
}

/** Why a picture by its address did not come (docs/specs/009-elements/images.md "A picture by its address"). */
export type ImageByUrlRefusal =
  | 'url_refused'
  | 'host_refused'
  | 'too_many_redirects'
  | 'timeout'
  | 'fetch_failed'
  | 'file_too_large'
  | 'not_an_image'
  | 'rate_limited'
  | 'images_unavailable'
  | 'not_enabled'
  // The api did not answer, or answered what no refusal names.
  | 'unreachable';

const IMAGE_BY_URL_REFUSALS: ReadonlySet<string> = new Set<ImageByUrlRefusal>([
  'url_refused',
  'host_refused',
  'too_many_redirects',
  'timeout',
  'fetch_failed',
  'file_too_large',
  'not_an_image',
  'rate_limited',
  'images_unavailable',
  'not_enabled',
]);

/** A picture by its address: a file of its bytes and the type they show, named by its address; or why not. */
export type ImageByUrl = { ok: true; file: File } | { ok: false; reason: ImageByUrlRefusal };

/** The picture name the api answers, percent-encoded as a header must be; `image` when it does not decode. */
function pictureNameOf(header: string | null): string {
  if (!header) return 'image';
  try {
    return decodeURIComponent(header) || 'image';
  } catch {
    return header;
  }
}

/** Asks the api for the picture at `address`, to upload into the gallery as a file is. */
export async function apiImageByUrl(ownerId: string, address: string): Promise<ImageByUrl> {
  let res: Response;
  try {
    res = await apiFetch(
      `${API_BASE}/images/by-url?${new URLSearchParams({ url: address }).toString()}`,
      { headers: await apiHeaders(ownerId) },
    );
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
  // A 5xx reported (a picture's server too slow counts too, so a run of them shows); a 4xx is a refusal, said.
  await reportServerError(res, 'image by url');
  if (res.ok) {
    const type = res.headers.get('content-type') ?? '';
    const name = pictureNameOf(res.headers.get('X-Image-Original-Name'));
    return { ok: true, file: new File([await res.arrayBuffer()], name, { type }) };
  }
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  const error = typeof body?.error === 'string' ? body.error : '';
  return {
    ok: false,
    reason: IMAGE_BY_URL_REFUSALS.has(error) ? (error as ImageByUrlRefusal) : 'unreachable',
  };
}
