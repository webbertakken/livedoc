// /api/auth/* (docs/specs/014-identity/auth-and-guest-access.md): better-auth's
// own routes, behind LiveDoc's gates. Off (404) on a guest-only host. Every POST is rate limited per IP, a code is
// counted for its address before it is asked for (auth/code-request.ts), and linking or unlinking a sign-in method needs a fresh session.
import { clientRateKey } from '../client-ip';
import {
  createIdentity,
  FRESH_SESSION_AGE_S,
  type CodeSend,
  type ExecutionContextLike,
} from '../auth/identity';
import { throughAuthDoor } from '../auth/auth-doors';
import { admitCodeRequest } from '../auth/code-request';
import { knownBrowserCookie } from '../auth/known-browser';
import { json, notFound } from '../responses';
import { readOptionalBody } from './context';
import type { Env } from '../types';

const CODE_SEND_PATH = '/api/auth/email-otp/send-verification-otp';
const CODE_SIGN_IN_PATH = '/api/auth/sign-in/email-otp';
const FRESH_PATHS = new Set(['/api/auth/link-social', '/api/auth/unlink-account']);

function rateLimited(limiter: string, path: string): Response {
  console.warn(`[auth] rate_limited route=${path} limiter=${limiter}`);
  return json(
    { code: 'RATE_LIMITED', message: 'Too many attempts. Wait a minute and try again.' },
    {
      status: 429,
    },
  );
}

// A sign-in with a code: the browser is known to the address from now on, and a refused try is logged, by its reason.
async function afterCodeSignIn(env: Env, request: Request, response: Response): Promise<Response> {
  const body = await readOptionalBody(request);
  if (body instanceof Response || typeof body.email !== 'string') return response;
  if (!response.ok) {
    const answer: unknown = await response
      .clone()
      .json()
      .catch(() => null);
    const { code } = (answer ?? {}) as { code?: string };
    console.warn(`[auth] code_rejected status=${response.status} reason=${code ?? 'unknown'}`);
    return response;
  }
  const cookie = await knownBrowserCookie(request, env, body.email.toLowerCase(), Date.now());
  const answer = new Response(response.body, response);
  if (cookie) answer.headers.append('Set-Cookie', cookie);
  return answer;
}

export async function handleAuth(
  incoming: Request,
  env: Env,
  executionCtx?: ExecutionContextLike,
): Promise<Response> {
  const codeSend: CodeSend = { admitted: null, failed: false };
  const identity = createIdentity(env, executionCtx, codeSend);
  if (!identity) return notFound();
  const path = new URL(incoming.url).pathname.replace(/\/+$/, '');
  if (incoming.method === 'POST' && env.AUTH_RATE_LIMITER) {
    const { success } = await env.AUTH_RATE_LIMITER.limit({
      key: `auth:${clientRateKey(incoming)}`,
    });
    if (!success) return rateLimited('ip', path);
  }
  const request = await throughAuthDoor(incoming);
  if (request instanceof Response) return request;

  if (request.method === 'POST') {
    if (path === CODE_SEND_PATH) {
      const refusal = await admitCodeRequest(request, env, identity, codeSend);
      if (refusal) return refusal;
    }
    if (FRESH_PATHS.has(path)) {
      const current = await identity.api.getSession({ headers: request.headers });
      const created = current ? new Date(current.session.createdAt).getTime() : 0;
      if (current && Date.now() - created > FRESH_SESSION_AGE_S * 1000) {
        console.info(`[auth] session_not_fresh route=${path}`);
        return json(
          { code: 'SESSION_NOT_FRESH', message: 'Verify it is you, then try again.' },
          {
            status: 403,
          },
        );
      }
    }
  }
  const typed = path === CODE_SIGN_IN_PATH ? request.clone() : null;
  const response = await identity.handler(request);
  if (codeSend.failed) {
    return json(
      { code: 'EMAIL_SEND_FAILED', message: "We couldn't send the code. Try again in a minute." },
      { status: 502 },
    );
  }
  const newAddressesFrom = codeSend.admitted?.newAddressesFrom;
  if (response.ok && newAddressesFrom) return json({ success: true, newAddressesFrom });
  return typed ? afterCodeSignIn(env, typed, response) : response;
}
