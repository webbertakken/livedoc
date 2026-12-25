// A request for a sign-in code, before better-auth sees it (docs/specs/014-identity/auth-and-guest-access.md "How
// often a code may be asked for"): who asks, whether the ceilings admit it, and what the page is told.
import { clientRateKey } from '../client-ip';
import { json, notFound } from '../responses';
import { readOptionalBody } from '../routes/context';
import type { Env } from '../types';
import { admitCode } from './code-ceilings';
import type { CodeSend, Identity } from './identity';
import { identityConfigOf } from './identity-config';
import { isKnownBrowser } from './known-browser';

async function isOwnMailbox(
  request: Request,
  env: Env,
  identity: Identity,
  email: string,
  now: number,
): Promise<boolean> {
  if (!request.headers.has('Cookie')) return false;
  if (await isKnownBrowser(request, env, email, now)) return true;
  const current = await identity.api.getSession({ headers: request.headers });
  return current?.user.email.toLowerCase() === email;
}

// Another site's page, or a body better-auth does not read: it refuses these itself, so they cost the mailbox nothing.
const isReadByBetterAuth = (request: Request, env: Env): boolean => {
  const origin = request.headers.get('Origin');
  const json = request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json');
  return Boolean(json) && (origin === null || origin === identityConfigOf(env).origin);
};

function codesUsedUp(nextAt: number, now: number): Response {
  return json(
    { code: 'CODES_USED_UP', message: 'This address was sent too many codes.', nextAt },
    { status: 429, headers: { 'Retry-After': String(Math.ceil((nextAt - now) / 1000)) } },
  );
}

/**
 * Admits the code this request asks for, on `codeSend`, or answers why not. An answer of null passes the request on;
 * a code nobody admitted is never sent.
 */
export async function admitCodeRequest(
  request: Request,
  env: Env,
  identity: Identity,
  codeSend: CodeSend,
): Promise<Response | null> {
  if (!isReadByBetterAuth(request, env)) return null;
  const body = await readOptionalBody(request.clone());
  if (body instanceof Response || typeof body.email !== 'string' || !body.email) return null;
  // Every other kind of code is off, and better-auth would send one only where there is an account.
  if (body.type !== 'sign-in') return notFound();
  const now = Date.now();
  const email = body.email.toLowerCase();
  const own = await isOwnMailbox(request, env, identity, email, now);
  const admission = await admitCode(env, { email, network: clientRateKey(request), own }, now);
  if (!admission.ok) return codesUsedUp(admission.nextAt, now);
  codeSend.admitted = { email, newAddressesFrom: admission.newAddressesFrom };
  return null;
}
