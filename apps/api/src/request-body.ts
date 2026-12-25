// A request's body is never taken in further than its cap (docs/specs/015-api/api.md "Request bodies"). One that says
// its length is refused by it, unread (index.ts); one that does not is counted as it comes, at the api's one door, so no
// route has to think of it.
import { MAX_BODY_BYTES, MAX_IMAGE_BYTES } from './limits';

/** A body read whole only up to `most` bytes; null where it is longer, the rest let go unread. */
export async function bytesUpTo(
  body: ReadableStream<Uint8Array> | null,
  most: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!body) return new Uint8Array();
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > most) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  return bytes;
}

/**
 * The most a request's body may be, by its path; null where a door of its own keeps to less: a stored file's asks for
 * its length (docs/specs/006-document/blob-store.md "Refusals"), and sign-in's counts to a few kilobytes
 * (auth/auth-doors.ts).
 */
export function bodyCapOf(path: string): number | null {
  const [api, resource] = path.split('/').filter(Boolean);
  if (api === 'api' && (resource === 'files' || resource === 'auth')) return null;
  return api === 'api' && resource === 'images' ? MAX_IMAGE_BYTES : MAX_BODY_BYTES;
}

/** The request to go on with: the same, or with a body of no declared length counted and kept; null past its cap. */
export async function withCountedBody(request: Request): Promise<Request | null> {
  if (!request.body || Number.isFinite(declaredBytes(request))) return request;
  const cap = bodyCapOf(new URL(request.url).pathname);
  if (cap === null) return request;
  const body = await bytesUpTo(request.body, cap);
  return body && new Request(request, { body });
}

/** The length a request says its body has; NaN when it says none. */
const declaredBytes = (request: Request): number =>
  Number(request.headers.get('Content-Length')?.trim() || Number.NaN);
