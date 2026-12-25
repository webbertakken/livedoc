// The doors into better-auth (docs/specs/014-identity/auth-and-guest-access.md "What sign-in accepts"): only the paths
// the app uses answer, each takes only the fields the app sends, and every field has a length. So a stranger decides
// the size of nothing that sign-in keeps, and a new version of better-auth opens nothing by itself.
import { isProfilePictureUrl, MAX_PARTICIPANT_NAME_LEN } from '@livedoc/api-schema';
import { json, notFound } from '../responses';

const AUTH_BASE = '/api/auth';

/** The longest body of any of them; the largest the app sends is a sign-in with three addresses to come back to. */
export const AUTH_BODY_MAX_BYTES = 4_096;
/** The longest address a mailbox can have (RFC 5321, the path less its brackets). */
export const EMAIL_ADDRESS_MAX = 254;
/** Three of them, encrypted with the rest of a Google sign-in's state, fit the 4 KB a browser gives a cookie. */
export const RETURN_ADDRESS_MAX = 512;
// Ids, codes and names of kinds: better-auth's own are at most 32 characters.
const TOKEN_MAX = 128;

type Field = (value: unknown) => unknown;
type Fields = Readonly<Record<string, Field>>;

class FieldRefused extends Error {}

const textOf =
  (max: number): Field =>
  (value) => {
    if (typeof value !== 'string' || value.length > max) throw new FieldRefused();
    return value;
  };
const token = textOf(TOKEN_MAX);
const email = textOf(EMAIL_ADDRESS_MAX);
const name = textOf(MAX_PARTICIPANT_NAME_LEN);
const picture: Field = (value) => {
  if (value !== null && value !== '' && !isProfilePictureUrl(value)) throw new FieldRefused();
  return value;
};
const flag: Field = (value) => {
  if (typeof value !== 'boolean') throw new FieldRefused();
  return value;
};
// An address too long to come back to is the front page: the person is signed in all the same.
const returnAddress: Field = (value) => {
  if (typeof value !== 'string') throw new FieldRefused();
  if (value.length <= RETURN_ADDRESS_MAX) return value;
  console.warn(`[auth] return_address_dropped length=${value.length}`);
  return '/';
};

const google: Fields = {
  provider: token,
  callbackURL: returnAddress,
  errorCallbackURL: returnAddress,
  newUserCallbackURL: returnAddress,
  disableRedirect: flag,
};

const READS: ReadonlySet<string> = new Set([
  '/get-session',
  '/token',
  '/list-accounts',
  '/list-sessions',
  '/callback/google',
  // Where a sign-in that failed on its way back from Google ends, and what the deployment asks for its release.
  '/error',
  '/ok',
]);

const WRITES: Readonly<Record<string, Fields>> = {
  '/sign-in/social': google,
  '/link-social': google,
  '/unlink-account': { accountId: token, providerId: token },
  '/email-otp/send-verification-otp': { email, type: token },
  '/sign-in/email-otp': { email, otp: token, name },
  '/update-user': { name, image: picture },
  '/revoke-session': { token },
  '/revoke-other-sessions': {},
  '/sign-out': {},
};

const refused = (path: string, reason: string, status: number): Response => {
  console.warn(`[auth] body_refused route=${path} reason=${reason}`);
  return json({ code: 'BAD_REQUEST', message: 'This request cannot be read.' }, { status });
};

// The body's bytes, counted as they come, or null once there are more than the most: a request need not say its length.
async function readAtMost(request: Request, most: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const body: ReadableStream<Uint8Array> | null = request.body;
  const reader = body?.getReader();
  const read = new Uint8Array(most);
  let length = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > most) {
      await reader.cancel();
      return null;
    }
    read.set(value, length);
    length += value.length;
  }
  return read.slice(0, length);
}

function fieldsOf(bytes: Uint8Array): Record<string, unknown> | null {
  if (bytes.length === 0) return {};
  try {
    const body: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * The request better-auth is given: the same one, its body made again from the fields its door takes. A `Response` is
 * the refusal of one that has no door, is too long, or holds a field that is not what the app sends.
 */
export async function throughAuthDoor(request: Request): Promise<Request | Response> {
  const path = new URL(request.url).pathname.replace(/\/+$/, '').slice(AUTH_BASE.length);
  if (request.method === 'GET') return READS.has(path) ? request : notFound();
  if (request.method !== 'POST' || !Object.hasOwn(WRITES, path)) return notFound();
  const bytes = await readAtMost(request, AUTH_BODY_MAX_BYTES);
  if (bytes === null) return refused(path, 'too_long', 413);
  const sent = fieldsOf(bytes);
  if (sent === null) return refused(path, 'not_json', 400);
  const taken: Record<string, unknown> = {};
  for (const [field, read] of Object.entries(WRITES[path]!)) {
    if (sent[field] === undefined) continue;
    try {
      taken[field] = read(sent[field]);
    } catch (error) {
      if (!(error instanceof FieldRefused)) throw error;
      return refused(path, `field_${field}`, 400);
    }
  }
  const headers = new Headers(request.headers);
  headers.delete('Content-Length');
  headers.set('Content-Type', 'application/json');
  return new Request(request.url, { method: 'POST', headers, body: JSON.stringify(taken) });
}
