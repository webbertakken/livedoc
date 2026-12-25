import { describe, expect, it, vi } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import { NEW_ACCOUNT_MS } from './ceilings';
import { Payer, payerOf } from './payer';

// docs/specs/016-platform/written-rows.md "Who pays".

const NOW = Date.UTC(2026, 11, 24);
const from = (ip: string) =>
  new Request('https://docs.test', { headers: { 'CF-Connecting-IP': ip } });

function host() {
  const { env, sql } = sqliteD1({ BUG_REPORT_DOCUMENT_ID: 'tracker', BETTER_AUTH_SECRET: 's' });
  const account = sql.prepare(
    `INSERT INTO identity_users (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES (?, 'N', ?, 1, ?, ?)`,
  );
  const made = (id: string, at: number) => {
    const day = new Date(at).toISOString();
    account.run(id, `${id}@docs.test`, day, day);
  };
  made('acct_webber', NOW - 100 * NEW_ACCOUNT_MS);
  made('acct_old', NOW - NEW_ACCOUNT_MS - 1);
  made('acct_new', NOW - NEW_ACCOUNT_MS + 1);
  sql.exec(
    `INSERT INTO documents (id, owner_id, name, saved_at, created_at) VALUES ('tracker', 'acct_webber', 'T', 0, 0)`,
  );
  return env as Env;
}

describe('who pays', () => {
  it('is the network for a guest, whatever id he comes with', async () => {
    const env = host();
    const one = await payerOf(env, from('203.0.113.7'), 'guest-1', NOW);
    expect(one.group).toBe('guest');
    expect(await payerOf(env, from('203.0.113.200'), 'guest-2', NOW)).toEqual(one);
    expect(await payerOf(env, from('203.0.114.7'), 'guest-1', NOW)).not.toEqual(one);
    const wide = await payerOf(env, from('2001:db8:1:1200::1'), null, NOW);
    // A home or a free tunnel holds a whole /48.
    expect(await payerOf(env, from('2001:db8:1:ff00:9::2'), null, NOW)).toEqual(wide);
    expect(await payerOf(env, from('2001:db8:2:1200::1'), null, NOW)).not.toEqual(wide);
  });

  it('is the account for a person, new for a week, and the operator by his Bug Tracker', async () => {
    const env = host();
    const groups = ['acct_old', 'acct_new', 'acct_nobody', 'acct_webber'].map(
      async (id) => (await payerOf(env, from('203.0.113.7'), id, NOW)).group,
    );
    expect(await Promise.all(groups)).toEqual([
      'account',
      'new-account',
      'new-account',
      'operator',
    ]);
  });

  it('names nobody: a salted hash alone', async () => {
    const env = host();
    const payer = await payerOf(env, from('203.0.113.7'), 'acct_old', NOW);
    expect(Payer.write(payer)).toMatch(/^account:[0-9a-f]{32}$/);
    const other = { ...env, BETTER_AUTH_SECRET: 'another' } as Env;
    expect((await payerOf(other, from('203.0.113.7'), 'acct_old', NOW)).key).not.toBe(payer.key);
  });

  it('keeps an account to its own ceiling when the database cannot say how old it is', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = {
      DB: { prepare: () => ({ bind: () => ({ first: () => Promise.reject(new Error('down')) }) }) },
    };
    const payer = await payerOf(env as unknown as Env, from('203.0.113.7'), 'acct_x', NOW);
    expect(payer.group).toBe('account');
    vi.restoreAllMocks();
  });

  it('reads back what it writes, and nothing else', () => {
    const payer: Payer = { group: 'guest', key: 'abc' };
    expect(Payer.read(Payer.write(payer))).toEqual(payer);
    for (const forged of ['', 'guest', 'webber:abc', 'guest:a:b', 'guest:A B', null])
      expect(Payer.read(forged)).toBeNull();
  });
});
