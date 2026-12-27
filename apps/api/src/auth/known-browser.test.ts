import { describe, expect, it } from 'vitest';
import type { Env } from '../types';
import { isKnownBrowser, KNOWN_BROWSER_TTL_S, knownBrowserCookie } from './known-browser';

// docs/specs/014-identity/auth-and-guest-access.md "How often a code may be asked for", a browser of one's own.

const NOW = Date.UTC(2026, 11, 3, 12);
const ANN = 'ann@example.com';
const hostAt = (origin: string, secret = 's'.repeat(40)) =>
  ({ APP_BASE_URL: origin, BETTER_AUTH_SECRET: secret, EMAIL_OUTBOX: '1' }) as Partial<Env> as Env;
const env = hostAt('https://docs.test');

const carrying = (cookie?: string) =>
  new Request('https://docs.test/api/auth/x', { headers: cookie ? { Cookie: cookie } : {} });

const cookiePair = async (host: Env = env) =>
  (await knownBrowserCookie(carrying(), host, ANN, NOW))!.split(';')[0]!;

describe('knownBrowserCookie', () => {
  it('is out of a script\u2019s reach, sent to sign-in alone, and names no address', async () => {
    const cookie = await knownBrowserCookie(carrying(), env, ANN, NOW);

    expect(cookie).toMatch(/^__Secure-livedoc\.known_browser=/);
    expect(cookie).toContain('; Path=/api/auth; HttpOnly; SameSite=Lax; Secure');
    expect(cookie).not.toContain('ann');
  });

  it('works on a local host without https', async () => {
    const local = hostAt('http://localhost:4000');
    const cookie = await knownBrowserCookie(carrying(), local, ANN, NOW);

    expect(cookie).toMatch(/^livedoc\.known_browser=/);
    expect(cookie).not.toContain('Secure');
    expect(await isKnownBrowser(carrying(await cookiePair(local)), local, ANN, NOW)).toBe(true);
  });

  it('is none on a host without a secret, where no cookie is believed either', async () => {
    const guestOnly = hostAt('https://docs.test', '');

    expect(await knownBrowserCookie(carrying(), guestOnly, ANN, NOW)).toBeNull();
    expect(await isKnownBrowser(carrying(await cookiePair()), guestOnly, ANN, NOW)).toBe(false);
  });
});

describe('isKnownBrowser', () => {
  it('believes the cookie among others, for its own address, while it lasts', async () => {
    const request = carrying(`a=b; ${await cookiePair()}; c=d`);

    expect(await isKnownBrowser(request, env, ANN, NOW)).toBe(true);
    expect(await isKnownBrowser(request, env, 'bob@example.com', NOW)).toBe(false);
    expect(await isKnownBrowser(request, env, ANN, NOW + KNOWN_BROWSER_TTL_S * 1000)).toBe(false);
  });

  it('believes no other cookie', async () => {
    const [name, value] = (await cookiePair()).split('=') as [string, string];
    const signature = value.split('.')[1];
    const later = NOW + 2 * KNOWN_BROWSER_TTL_S * 1000;

    for (const forged of [
      undefined,
      'a=b',
      `${name}=`,
      `${name}=${later}`,
      `${name}=${later}.${signature}`,
      `${name}=x.${signature}`,
    ]) {
      expect(await isKnownBrowser(carrying(forged), env, ANN, NOW)).toBe(false);
    }
  });
});
