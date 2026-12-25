import { afterEach, describe, expect, it, vi } from 'vitest';
import { isCallerLimited } from './caller-limit';
import type { Env } from './types';

// docs/specs/016-platform/written-rows.md "Limits by the minute".

const limiter = (most: number) => {
  const counts = new Map<string, number>();
  return {
    limit: async ({ key }: { key: string }) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= most };
    },
  };
};
const from = (ip: string) =>
  new Request('https://docs.test', { headers: { 'CF-Connecting-IP': ip } });

afterEach(() => void vi.restoreAllMocks());

describe('a limit by the minute', () => {
  it('holds one id to its own', async () => {
    const own = limiter(1);
    const asked = { env: {} as Env, request: from('203.0.113.7') };
    expect(await isCallerLimited(asked, own, { name: 'x', id: 'guest' })).toBe(false);
    expect(await isCallerLimited(asked, own, { name: 'x', id: 'guest' })).toBe(true);
    expect(await isCallerLimited(asked, own, { name: 'x', id: 'other' })).toBe(false);
  });

  it('holds twenty guest ids from one network to one limit, whatever address they rotate', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = { GUEST_NETWORK_RATE_LIMITER: limiter(5) } as unknown as Env;
    const answers: boolean[] = [];
    for (let i = 0; i < 20; i++) {
      const request = from(`2001:db8:1:12${String(i).padStart(2, '0')}::1`);
      answers.push(await isCallerLimited({ env, request }, limiter(1), { name: '', id: `g${i}` }));
    }
    expect(answers.filter((limited) => !limited)).toHaveLength(5);
    const elsewhere = { env, request: from('198.51.100.1') };
    expect(await isCallerLimited(elsewhere, undefined, { name: '', id: 'g' })).toBe(false);
  });

  it('keeps an account to its own limit alone', async () => {
    const network = { limit: vi.fn(async () => ({ success: false })) };
    const env = { GUEST_NETWORK_RATE_LIMITER: network } as unknown as Env;
    const asked = { env, request: from('203.0.113.7') };
    expect(await isCallerLimited(asked, limiter(1), { name: 'x', id: 'acct_1' })).toBe(false);
    expect(network.limit).not.toHaveBeenCalled();
  });

  it('counts what fetches from elsewhere apart, and stops nobody without a limiter', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = { GUEST_NETWORK_FETCH_RATE_LIMITER: limiter(0) } as unknown as Env;
    const asked = { env, request: from('203.0.113.7') };
    expect(await isCallerLimited(asked, undefined, { name: 'x', id: 'g', fetches: true })).toBe(
      true,
    );
    expect(await isCallerLimited(asked, undefined, { name: 'x', id: 'g' })).toBe(false);
  });
});
