import { afterEach, describe, expect, it, vi } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import {
  BEST_EFFORT_SHARE,
  EMAIL_DAILY_LIMIT_DEFAULT,
  emailLimits,
  takeEmailRoom,
  TYPED_ADDRESS_SHARE,
} from './ceilings';

// docs/specs/014-identity/transactional-email.md "Ceilings".
describe('emailLimits', () => {
  const most = (limit: string | undefined, name: string) =>
    emailLimits({ EMAIL_DAILY_LIMIT: limit }, 'a@b.test', { typedBy: 'acct_a' }).find(
      (l) => l.name === name,
    )?.most;

  it('takes its shares of what the provider sends in a day', () => {
    expect(most('100', 'best-effort-total')).toBe(35);
    expect(most('100', 'typed-total')).toBe(20);
    expect(most('1', 'typed-total')).toBe(1);
  });

  it.each([undefined, '', '0', 'plenty'])('reads the default for %j', (limit) => {
    expect(most(limit, 'typed-total')).toBe(EMAIL_DAILY_LIMIT_DEFAULT * TYPED_ADDRESS_SHARE);
  });

  it('leaves the sign-in codes room when a provider’s day touches two of ours', () => {
    expect(2 * BEST_EFFORT_SHARE).toBeLessThan(1);
    expect(TYPED_ADDRESS_SHARE).toBeLessThan(BEST_EFFORT_SHARE);
  });

  it('counts an account’s own address by its mailbox, a tenth of what all of them share', () => {
    expect(emailLimits({}, 'A+x@b.test', 'account')).toEqual([
      { name: 'account-mailbox:a@b.test', per: 'day', most: 35 },
      { name: 'best-effort-total', per: 'day', most: 350 },
    ]);
  });

  it('leaves a mailbox ten a day where the provider sends few', () => {
    expect(emailLimits({ EMAIL_DAILY_LIMIT: '100' }, 'a@b.test', 'account')[0]!.most).toBe(10);
  });

  it('counts a visitor’s typed address without a sender', () => {
    const names = emailLimits({}, 'a@b.test', { typedBy: null }).map((l) => l.name.split(':')[0]);
    expect([...new Set(names)]).toEqual(['typed-mailbox', 'typed-total', 'best-effort-total']);
  });
});

describe('takeEmailRoom', () => {
  afterEach(() => vi.restoreAllMocks());

  it('names the ceiling in the log, and neither the person nor the mailbox', async () => {
    const { env } = sqliteD1({ EMAIL_DAILY_LIMIT: '1000' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let i = 0; i < 3; i++)
      expect(await takeEmailRoom(env, 'one@b.test', { typedBy: 'acct_a' })).toBe(true);
    expect(await takeEmailRoom(env, 'one@b.test', { typedBy: 'acct_a' })).toBe(false);
    expect(warn.mock.calls).toEqual([['[email] held ceiling=typed-mailbox']]);
  });

  it('holds an email it cannot count, and lets the operator’s through', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = {
      DB: {
        prepare: () => {
          throw new Error('storage unavailable');
        },
      },
    } as unknown as Parameters<typeof takeEmailRoom>[0];
    expect(await takeEmailRoom(broken, 'one@b.test', 'account')).toBe(false);
    expect(error).toHaveBeenCalledOnce();
    expect(await takeEmailRoom(broken, 'one@b.test', 'operator')).toBe(true);
  });
});
