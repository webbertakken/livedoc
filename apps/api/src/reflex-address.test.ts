import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';
import { REFLEX_PATH } from './reflex-address';
import type { Env } from './types';

// docs/specs/017-telemetry/reflex.md "The small address".

const REFLEX = 'https://reflex.example/mona/harbour';
const IP = '203.0.113.7';
const GUEST = 'a-guest-of-this-test';

// No database: whatever asked one would throw.
const env = (more: Partial<Env> = {}) =>
  ({ REFLEX_URL: REFLEX, REFLEX_SITE_KEY: 'site-key', ...more }) as Env;

const told = (init: RequestInit = {}, headers: Record<string, string> = {}) =>
  new Request(`https://docs.nu${REFLEX_PATH}`, {
    method: 'POST',
    body: JSON.stringify({ version: 'abc', by: 'person', runs: 1 }),
    ...init,
    headers: { 'sec-fetch-site': 'same-origin', 'cf-connecting-ip': IP, ...headers },
  });

const send = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));

beforeEach(() => {
  send.mockClear();
  vi.stubGlobal('fetch', send);
});
afterEach(() => vi.unstubAllGlobals());

describe('the small address for Reflex', () => {
  it('passes a visit on, with nothing of who sent it', async () => {
    const answer = await worker.fetch(
      told(
        {},
        {
          'x-owner-id': GUEST,
          cookie: `guest=${GUEST}`,
          referer: 'https://docs.nu/document/secret',
        },
      ),
      env(),
    );

    expect(answer.status).toBe(204);
    const [to, init] = send.mock.calls[0]!;
    expect(to).toBe(REFLEX);
    expect(JSON.parse(init!.body as string)).toEqual({
      place: 'browser',
      version: 'abc',
      by: 'person',
      runs: 1,
    });
    expect(Object.keys(init!.headers!).sort()).toEqual(['authorization', 'content-type']);
    expect(JSON.stringify(init)).not.toMatch(new RegExp(`${GUEST}|${IP}|secret`));
  });

  it('sets no cookie for a visit', async () => {
    const answer = await worker.fetch(told(), env());

    expect(answer.headers.get('set-cookie')).toBeNull();
  });

  it('is not there where no address of Reflex is set, as on a self-host', async () => {
    const answer = await worker.fetch(told(), env({ REFLEX_URL: undefined }));

    expect(answer.status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });

  it('passes nothing on for a page of another site, or for a robot', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const elsewhere = await worker.fetch(told({}, { 'sec-fetch-site': 'cross-site' }), env());
    const robot = await worker.fetch(told({}, { 'user-agent': 'Googlebot/2.1' }), env());

    expect([elsewhere.status, robot.status]).toEqual([403, 204]);
    expect(send).not.toHaveBeenCalled();
  });

  it('answers when Reflex is away, and says so in the log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    send.mockRejectedValueOnce(new Error('away'));

    const answer = await worker.fetch(told(), env());

    expect(answer.status).toBe(502);
    expect(log).toHaveBeenCalledOnce();
  });
});
