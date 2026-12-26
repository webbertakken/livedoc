import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';
import { sqliteD1 } from './test-sqlite-d1';
import type { Env } from './types';

// A guest's id outlives what page scripts wrote (docs/specs/014-identity/auth-and-guest-access.md "The guest cookie"),
// through the whole front door over a real SQLite D1. WebKit deletes `localStorage` after seven days of use without a
// visit and leaves a cookie the server set, so "a browser that forgot" here keeps its cookies and nothing else.
const ORIGIN = 'https://docs.test';
const SIGN_IN = { BETTER_AUTH_SECRET: 's'.repeat(40), APP_BASE_URL: ORIGIN };
const executionCtx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

type Guest = { ownerId: string | null; ownerSig: string | null; returning: boolean };

let env: Env;

// A browser: its cookies, by path as a browser sends them, and the fetch metadata of the page that asks.
function browser() {
  const jar = new Map<string, { value: string; path: string }>();
  const call = async (path: string, init: RequestInit = {}, site = 'same-origin') => {
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    headers.set('Sec-Fetch-Site', site);
    const sent = [...jar].filter(([, cookie]) => path.startsWith(cookie.path));
    if (sent.length > 0) headers.set('Cookie', sent.map(([n, c]) => `${n}=${c.value}`).join('; '));
    const res = await worker.fetch(
      new Request(`${ORIGIN}${path}`, { ...init, headers }),
      env,
      executionCtx,
    );
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split('; ');
      const at = pair!.indexOf('=');
      const path = attributes.find((a) => a.startsWith('Path='))?.slice(5) ?? '/';
      if (attributes.includes('Max-Age=0')) jar.delete(pair!.slice(0, at));
      else jar.set(pair!.slice(0, at), { value: pair!.slice(at + 1), path });
    }
    return res;
  };
  const askGuestId = async (
    body: object = {},
    headers: Record<string, string> = {},
    site?: string,
  ) =>
    (
      await call('/api/guest-id', { method: 'POST', body: JSON.stringify(body), headers }, site)
    ).json<Guest>();
  return { jar, call, askGuestId };
}

const as = (guest: Guest): Record<string, string> => ({
  'X-Owner-Id': guest.ownerId!,
  ...(guest.ownerSig ? { 'X-Owner-Sig': guest.ownerSig } : {}),
});

async function folderNames(page: ReturnType<typeof browser>, guest: Guest): Promise<string[]> {
  const res = await page.call('/api/folders', { headers: as(guest) });
  return (await res.json<{ folders: { name: string }[] }>()).folders.map((f) => f.name);
}

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  env = sqliteD1(SIGN_IN).env;
});

describe('a guest whose browser forgot what scripts wrote', () => {
  it('is the same guest again, and finds what is on the server', async () => {
    const page = browser();
    const before = await page.askGuestId();
    await page.call('/api/folders', {
      method: 'POST',
      headers: as(before),
      body: JSON.stringify({ id: crypto.randomUUID(), name: 'Kept' }),
    });

    const after = await page.askGuestId();

    expect(after).toEqual({ ...before, returning: true });
    expect(await folderNames(page, after)).toEqual(['Kept']);
  });

  it('is the same guest again on a guest-only host, which signs nothing', async () => {
    env = sqliteD1({}).env;
    const page = browser();
    const before = await page.askGuestId();

    expect(before.ownerSig).toBeNull();
    expect(await page.askGuestId()).toEqual({ ...before, returning: true });
  });

  it('is somebody else in another browser', async () => {
    const before = await browser().askGuestId();
    const other = await browser().askGuestId();

    expect(other.ownerId).not.toBe(before.ownerId);
    expect(other.returning).toBe(false);
  });
});

describe('the guest cookie', () => {
  const lineOf = async (path: string, headers: Record<string, string>) => {
    const res = await worker.fetch(
      new Request(`${path}/api/guest-id`, { method: 'POST', headers }),
      env,
      executionCtx,
    );
    return res.headers.get('Set-Cookie');
  };

  it('is out of a script’s reach and sent to its one route alone', async () => {
    expect(await lineOf(ORIGIN, { 'Sec-Fetch-Site': 'same-origin' })).toMatch(
      /^__Secure-livedoc\.guest=[0-9a-f-]{36}\.[\w-]+; Max-Age=34560000; Path=\/api\/guest-id; HttpOnly; SameSite=Lax; Secure$/,
    );
  });

  it('works on a guest-only host without https', async () => {
    env = sqliteD1({}).env;
    expect(await lineOf('http://home.test', { Origin: 'http://home.test' })).toMatch(
      /^livedoc\.guest=[0-9a-f-]{36}; Max-Age=34560000; Path=\/api\/guest-id; HttpOnly; SameSite=Lax$/,
    );
  });

  it('is neither read nor set for a page of another site or a sibling host', async () => {
    const page = browser();
    const mine = await page.askGuestId();
    const held = structuredClone([...page.jar]);

    for (const site of ['cross-site', 'same-site', 'none']) {
      const answer = await page.askGuestId({}, {}, site);
      expect(answer.returning).toBe(false);
      expect(answer.ownerId).not.toBe(mine.ownerId);
    }
    expect([...page.jar]).toEqual(held);
    expect(await lineOf(ORIGIN, { Origin: 'https://elsewhere.test' })).toBeNull();
    expect(await lineOf(ORIGIN, {})).toBeNull();
  });

  it('believes no id without its signature, from the cookie or from the headers', async () => {
    const victim = await browser().askGuestId();
    const page = browser();
    const own = await page.askGuestId();
    const name = [...page.jar.keys()][0]!;

    for (const value of [
      victim.ownerId!,
      `${victim.ownerId}.`,
      `${victim.ownerId}.${own.ownerSig}`,
      `acct_${'a'.repeat(24)}.${own.ownerSig}`,
      '.',
    ]) {
      page.jar.set(name, { value, path: '/' });
      expect(await page.askGuestId()).toMatchObject({ returning: false });
    }
    const harvested = await browser().askGuestId({}, { 'X-Owner-Id': victim.ownerId! });
    expect(harvested.ownerId).not.toBe(victim.ownerId);
  });

  it('is given to a guest who holds an id from before the cookie', async () => {
    const before = await browser().askGuestId();
    const page = browser();

    expect(await page.askGuestId({}, as(before))).toEqual({ ...before, returning: true });
    expect(await page.askGuestId()).toEqual({ ...before, returning: true });
  });

  it('makes nobody when only a returning guest is asked for', async () => {
    const page = browser();
    expect(await page.askGuestId({ returningOnly: true })).toEqual({
      ownerId: null,
      ownerSig: null,
      returning: false,
    });
    expect(page.jar.size).toBe(0);
  });

  it('is kept off every other route', async () => {
    const page = browser();
    await page.askGuestId();
    expect((await page.call('/api/folders')).status).toBe(400);
  });
});
