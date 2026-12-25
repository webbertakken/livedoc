// A picture by its address (docs/specs/009-elements/images.md "A picture by its address"): GET /api/images/by-url?url=
// fetches one picture of the public web with public-fetch.ts's guards, https only, checks its type and first bytes
// agree, and answers the bytes for the browser to upload into the gallery through POST /api/images. Never the whole
// address in a log: it may carry a token in its query.
import { isCallerLimited } from '../caller-limit';
import { fetchPublicBytes } from '../public-fetch';
import { ACCEPTED_IMAGE_TYPES, sniffImageType } from '../image-sniff';
import { MAX_IMAGE_BYTES } from '../limits';
import { forbidden, json, rasterImage, rateLimited } from '../responses';
import { requireOwner, type RouteContext } from './context';

/** The longest address fetched (D662). Safe range 256 to 8192. */
export const IMAGE_URL_LENGTH_MAX = 2048;
/** Redirects a fetch follows (D663). Safe range 0 to 5. */
export const IMAGE_URL_REDIRECTS_MAX = 3;
/** How long a fetch may take, redirects included (D664). Safe range 5 000 to 30 000 ms. */
export const IMAGE_URL_FETCH_MS = 10_000;
/** How the fetch names itself (D665). */
export const IMAGE_URL_USER_AGENT = 'livedoc-image/1.0 (+https://docs.nu)';

/** Why a picture by its address is refused, as answered (`{ error }`) and logged. */
export type ImageByUrlRefusal =
  | 'not_enabled'
  | 'forbidden'
  | 'url_refused'
  | 'rate_limited'
  | 'host_refused'
  | 'too_many_redirects'
  | 'timeout'
  | 'fetch_failed'
  | 'file_too_large'
  | 'not_an_image';

const STATUS: Record<ImageByUrlRefusal, number> = {
  not_enabled: 404,
  forbidden: 403,
  url_refused: 400,
  rate_limited: 429,
  host_refused: 422,
  too_many_redirects: 422,
  timeout: 504,
  fetch_failed: 422,
  file_too_large: 413,
  not_an_image: 415,
};

/** The address as fetched: https, no port but its own, no credentials, not too long; else null. */
export function pictureAddress(raw: string | null): URL | null {
  if (!raw || raw.length > IMAGE_URL_LENGTH_MAX) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

/** What fetching said, in this route's words: a refused address or host, its redirects, time, size or status. */
function refusalOf(reason: string): ImageByUrlRefusal {
  if (reason === 'address_refused' || reason === 'host_refused') return 'host_refused';
  if (reason === 'too_many_redirects' || reason === 'timeout') return reason;
  if (reason === 'too_large') return 'file_too_large';
  return 'fetch_failed';
}

/**
 * The address's last path segment as the gallery's original name, percent-encoded as the upload's header is (a header
 * is Latin-1 only; POST /api/images decodes it and cuts it to 255 characters); `image` when it has none.
 */
export function originalNameOfAddress(url: URL): string {
  return url.pathname.split('/').filter(Boolean).at(-1) ?? 'image';
}

/** The type a server named, without its parameters, lower-cased. */
const declaredType = (header: string): string => header.split(';')[0]!.trim().toLowerCase();

export async function fetchImageByUrl(ctx: RouteContext): Promise<Response> {
  const { env, url: requestUrl } = ctx;
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  let host = '';
  const refuse = (reason: ImageByUrlRefusal, extra: Record<string, unknown> = {}): Response => {
    console.info('[image-url] refused', { reason, host, owner, ...extra });
    if (reason === 'forbidden') return forbidden('forbidden');
    if (reason === 'not_enabled') return json({ error: reason }, { status: 404 });
    if (reason === 'rate_limited') return rateLimited();
    return json({ error: reason }, { status: STATUS[reason] });
  };
  if (env.IMAGES_BY_URL !== 'on') return refuse('not_enabled');
  // A person's menu item: never an API token's or a workbench session's (D661).
  if (ctx.token || ctx.workbench) return refuse('forbidden');
  const address = pictureAddress(requestUrl.searchParams.get('url'));
  if (!address) return refuse('url_refused');
  host = address.hostname;
  const limiter = env.IMAGE_URL_RATE_LIMITER;
  if (await isCallerLimited(ctx, limiter, { name: 'image-url', id: owner, fetches: true }))
    return refuse('rate_limited');
  const started = Date.now();
  const got = await fetchPublicBytes(address.href, {
    timeoutMs: IMAGE_URL_FETCH_MS,
    maxBytes: MAX_IMAGE_BYTES,
    maxRedirects: IMAGE_URL_REDIRECTS_MAX,
    userAgent: IMAGE_URL_USER_AGENT,
    accept: ACCEPTED_IMAGE_TYPES.join(', '),
    httpsOnly: true,
  });
  const ms = Date.now() - started;
  if (!got.ok) return refuse(refusalOf(got.reason), { why: got.reason, ms });
  // The server's type must name one the gallery takes, and the first bytes must show that same one.
  const named = declaredType(got.type);
  const sniffed = sniffImageType(got.bytes);
  if (!sniffed || sniffed !== named) return refuse('not_an_image', { named, ms });
  console.info('[image-url] fetched', {
    host,
    type: sniffed,
    bytes: got.bytes.byteLength,
    ms,
    hops: got.hops,
  });
  const response = rasterImage(got.bytes, sniffed, 'no-store');
  response.headers.set('X-Image-Original-Name', originalNameOfAddress(new URL(got.url)));
  return response;
}
