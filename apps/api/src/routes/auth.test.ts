import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import { handleAuth } from './auth';

const ORIGIN = 'https://docs.test';
const SIGN_IN = { BETTER_AUTH_SECRET: 's'.repeat(40), APP_BASE_URL: ORIGIN, EMAIL_OUTBOX: '1' };

const limiter = (success: boolean) => ({
  limit: vi.fn(async (_input: { key: string }) => ({ success })),
});

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      'CF-Connecting-IP': '203.0.113.9',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const get = (path: string, cookie: string) =>
  new Request(`${ORIGIN}${path}`, { headers: { Cookie: cookie } });

let env: Env;

beforeEach(() => {
  env = sqliteD1(SIGN_IN).env;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

async function signedInCookie(): Promise<string> {
  await handleAuth(
    post('/api/auth/email-otp/send-verification-otp', { email: 'a@b.co', type: 'sign-in' }),
    env,
  );
  const row = (await env.DB.prepare(
    'SELECT subject FROM email_outbox ORDER BY id DESC',
  ).first()) as {
    subject: string;
  };
  const res = await handleAuth(
    post('/api/auth/sign-in/email-otp', { email: 'a@b.co', otp: row.subject.split(' ')[0] }),
    env,
  );
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

describe('handleAuth', () => {
  it('is absent on a guest-only host', async () => {
    expect((await handleAuth(post('/api/auth/sign-out', {}), sqliteD1({}).env)).status).toBe(404);
  });

  it('limits every POST per network', async () => {
    env = { ...env, AUTH_RATE_LIMITER: limiter(false) };
    const res = await handleAuth(post('/api/auth/sign-out', {}), env);
    expect(res.status).toBe(429);
    expect(env.AUTH_RATE_LIMITER!.limit).toHaveBeenCalledWith({ key: 'auth:203.0.113.9' });
    expect(console.warn).toHaveBeenCalledWith(
      '[auth] rate_limited route=/api/auth/sign-out limiter=ip',
    );
  });

  it('leaves a request that names no address to better-auth', async () => {
    const garbage = await handleAuth(
      post('/api/auth/email-otp/send-verification-otp', 'not json'),
      env,
    );
    expect(garbage.status).toBe(400);
    const noAddress = await handleAuth(
      post('/api/auth/email-otp/send-verification-otp', { type: 'sign-in' }),
      env,
    );
    expect(noAddress.status).toBe(400);
    const notAnAddress = await handleAuth(
      post('/api/auth/email-otp/send-verification-otp', { email: 'ann', type: 'sign-in' }),
      env,
    );
    expect(await notAnAddress.json()).toMatchObject({ code: 'INVALID_EMAIL' });
  });

  it('logs a refused code by its reason, never the address', async () => {
    await handleAuth(post('/api/auth/sign-in/email-otp', { email: 'a@b.co', otp: 'x' }), env);
    expect(console.warn).toHaveBeenCalledWith('[auth] code_rejected status=400 reason=INVALID_OTP');
  });

  it('asks for a fresh sign-in before removing a sign-in method', async () => {
    const cookie = await signedInCookie();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 11 * 60_000);
    const res = await handleAuth(
      post('/api/auth/unlink-account', { providerId: 'google' }, { Cookie: cookie }),
      env,
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: 'SESSION_NOT_FRESH' });
  });

  it('logs [auth] jwks_undecryptable when the secret changed under the session-token keys', async () => {
    const first = await signedInCookie();
    expect((await handleAuth(get('/api/auth/token', first), env)).status).toBe(200);
    env = { ...env, BETTER_AUTH_SECRET: 't'.repeat(40) };
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const second = await signedInCookie();
    const res = await handleAuth(get('/api/auth/token', second), env);
    expect(res.status).toBe(500);
    expect(error).toHaveBeenCalledWith('[auth] jwks_undecryptable');
  });

  it('passes a fresh session through to better-auth', async () => {
    const cookie = await signedInCookie();
    const res = await handleAuth(
      post('/api/auth/unlink-account', { providerId: 'google' }, { Cookie: cookie }),
      env,
    );
    expect(res.status).not.toBe(403);
  });
});
