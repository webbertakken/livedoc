import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindTestRowLedgers } from '../test-rows-ledger';
import type { Env } from '../types';
import {
  EARLY_WARNING_ROWS,
  GROUP_GRACE_ROWS,
  GROUP_ROWS_PER_DAY,
  GROUP_STOPS_AT_ROWS,
  PAYER_GRACE_ROWS,
  PAYER_ROWS_PER_DAY,
} from './ceilings';
import { rowLedger } from './ledger-client';
import type { Payer, PayerGroup } from './payer';

// docs/specs/016-platform/written-rows.md "Ceilings", "Counting" and "Webber hears of it".

const tellOperator = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../worker-issues/operator-notice', () => ({ tellOperator }));

const NOON = Date.UTC(2026, 11, 24, 12);
const MIDNIGHT = Date.UTC(2026, 11, 25);

beforeEach(() => {
  vi.useFakeTimers({ now: NOON });
  tellOperator.mockClear();
  tellOperator.mockResolvedValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const payer = (group: PayerGroup, n = 0): Payer => ({ group, key: `k${n}` });

function counters() {
  const env = {} as Env;
  const rows = bindTestRowLedgers(env);
  const ledger = rowLedger(env)!;
  const spend = async (who: Payer, much: number) => {
    await ledger.settle(who, much);
    await rows.settled();
  };
  const heard = () =>
    tellOperator.mock.calls.map(
      (call) => (call as unknown as [Env, { subject: string }])[1].subject,
    );
  return { rows, ledger, spend, heard };
}

describe('one payer', () => {
  it('takes rows up to its ceiling and is refused until the next UTC day', async () => {
    const { ledger, spend } = counters();
    const who = payer('guest');
    await spend(who, PAYER_ROWS_PER_DAY.guest - 10);

    expect(await ledger.take(who, 11, false)).toEqual({ ok: false, until: MIDNIGHT });
    expect(await ledger.take(who, 10, false)).toEqual({ ok: true });
    expect(await ledger.take(who, 1, false)).toEqual({ ok: false, until: MIDNIGHT });

    vi.setSystemTime(MIDNIGHT);
    expect(await ledger.take(who, 1_000, false)).toEqual({ ok: true });
  });

  it('gives the last rows to one of two who ask at the same moment', async () => {
    const { ledger, spend } = counters();
    const who = payer('account');
    await spend(who, PAYER_ROWS_PER_DAY.account - 100);

    const answers = await Promise.all([ledger.take(who, 80, false), ledger.take(who, 80, false)]);

    expect(answers.map((a) => a.ok)).toEqual([true, false]);
  });

  it('gets back what it took and did not write', async () => {
    const { ledger, spend, rows } = counters();
    const who = payer('guest');
    await spend(who, PAYER_ROWS_PER_DAY.guest - 100);
    await ledger.take(who, 100, false);

    await spend(who, -90);

    expect(rows.used('guest:k0')).toBe(PAYER_ROWS_PER_DAY.guest - 90);
    expect((await ledger.take(who, 90, false)).ok).toBe(true);
  });

  it('has a grace beyond the ceiling for what goes on, and an end to it', async () => {
    const { ledger, spend } = counters();
    const who = payer('guest');
    await spend(who, PAYER_ROWS_PER_DAY.guest);

    expect((await ledger.take(who, 1, false)).ok).toBe(false);
    expect((await ledger.take(who, PAYER_GRACE_ROWS, true)).ok).toBe(true);
    expect((await ledger.take(who, 1, true)).ok).toBe(false);
  });
});

describe('everybody together', () => {
  // Many payers, each within its own ceiling.
  const crowd = async (
    { spend }: ReturnType<typeof counters>,
    group: PayerGroup,
    rows: number,
  ): Promise<void> => {
    for (let n = 1, left = rows; left > 0; n++, left -= 1_000_000)
      await spend(payer(group, n), Math.min(left, 1_000_000));
  };

  it('holds all guests to one ceiling, and nobody else', async () => {
    const site = counters();
    await crowd(site, 'guest', GROUP_ROWS_PER_DAY.guest);

    expect((await site.ledger.take(payer('guest'), 1, false)).ok).toBe(false);
    expect((await site.ledger.take(payer('guest'), 1, true)).ok).toBe(true);
    expect((await site.ledger.take(payer('new-account'), 1, false)).ok).toBe(true);
    expect((await site.ledger.take(payer('account'), 1, false)).ok).toBe(true);
  });

  it('holds all new accounts to one ceiling, and older ones not', async () => {
    const site = counters();
    await crowd(site, 'new-account', GROUP_ROWS_PER_DAY['new-account']);

    expect((await site.ledger.take(payer('new-account'), 1, false)).ok).toBe(false);
    expect((await site.ledger.take(payer('account'), 1, false)).ok).toBe(true);
  });

  it('stops guests, then new accounts, then every account, and never the operator', async () => {
    const site = counters();
    const { take } = site.ledger;
    const goesOn = async () => ({
      guest: (await take(payer('guest'), 1, false)).ok,
      'new-account': (await take(payer('new-account'), 1, false)).ok,
      account: (await take(payer('account'), 1, false)).ok,
      operator: (await take(payer('operator'), 50_000_000, false)).ok,
    });
    await site.spend(payer('account', 9), GROUP_STOPS_AT_ROWS.guest);
    const before = await take(payer('guest'), 1, false);
    expect(before.ok).toBe(false);
    expect((await take(payer('new-account'), 1, false)).ok).toBe(true);

    await site.spend(
      payer('account', 9),
      GROUP_STOPS_AT_ROWS['new-account'] - GROUP_STOPS_AT_ROWS.guest,
    );
    expect((await take(payer('new-account', 2), 1, false)).ok).toBe(false);
    expect((await take(payer('account'), 1, false)).ok).toBe(true);

    await site.spend(
      payer('account', 9),
      GROUP_STOPS_AT_ROWS.account - GROUP_STOPS_AT_ROWS['new-account'],
    );
    expect(await goesOn()).toMatchObject({ account: true, operator: true });
    // The account above still had its lot; one that asks everybody's counter is refused.
    expect((await take(payer('account', 3), 1, false)).ok).toBe(false);
    expect((await take(payer('account', 3), GROUP_GRACE_ROWS / 2, true)).ok).toBe(true);
    expect((await take(payer('operator'), 1, false)).ok).toBe(true);
  });

  it('gives back what a payer took in advance once it rests', async () => {
    const { ledger, rows } = counters();
    await ledger.take(payer('guest'), 10, false);
    expect(rows.everyone().usedToday()).toBeGreaterThan(10);

    await vi.advanceTimersByTimeAsync(10_000);
    await rows.settled();

    expect(rows.everyone().usedToday()).toBe(10);
  });
});

describe('what counting costs', () => {
  it('writes a row for thousands counted, and forgets nothing it wrote ahead', async () => {
    const { ledger, spend, rows } = counters();
    const who = payer('guest');
    for (let i = 0; i < 1_000; i++) await ledger.take(who, 50, false);
    expect(rows.storageWrites()).toBeLessThan(30);

    // Evicted without a word: it comes back with a count that is not too low, and at most a step too high.
    rows.forget('guest:k0');
    expect(rows.used('guest:k0')).toBeGreaterThanOrEqual(50_000);
    expect(rows.used('guest:k0')).toBeLessThanOrEqual(55_000);
    await spend(who, 1);
  });

  it('stores the count as it is once it rests', async () => {
    const { ledger, rows } = counters();
    await ledger.take(payer('guest'), 7, false);
    await vi.advanceTimersByTimeAsync(10_000);

    rows.forget('guest:k0');

    expect(rows.used('guest:k0')).toBe(7);
  });
});

describe('when the counter cannot be asked', () => {
  it('stops guests and new accounts for a moment, and lets older accounts and the operator go on', async () => {
    const { ledger, rows } = counters();
    rows.offline.all = true;

    expect(await ledger.take(payer('guest'), 1, false)).toEqual({
      ok: false,
      until: NOON + 30_000,
    });
    expect((await ledger.take(payer('new-account'), 1, false)).ok).toBe(false);
    expect((await ledger.take(payer('account'), 1, false)).ok).toBe(true);
    expect((await ledger.take(payer('operator'), 1, false)).ok).toBe(true);
    expect(await ledger.settle(payer('guest'), 5)).toBe(false);
  });
});

describe('the operator hears of it', () => {
  it('once a day when all together write more than usual, before anybody is stopped', async () => {
    const { spend, heard } = counters();
    await spend(payer('account'), EARLY_WARNING_ROWS - 1_000);
    expect(heard()).toEqual([]);

    await spend(payer('account'), 3_000);
    await spend(payer('account'), 3_000);

    expect(heard()).toEqual(['LiveDoc writes more than usual today']);
  });

  it('once a day of each ceiling, at once', async () => {
    const { ledger, spend, heard, rows } = counters();
    await spend(payer('guest'), PAYER_ROWS_PER_DAY.guest);
    for (let i = 0; i < 5; i++) await ledger.take(payer('guest'), 1, false);
    await rows.settled();
    expect(heard()).toEqual(['A guest network reached its ceiling for today']);

    vi.setSystemTime(MIDNIGHT + 1);
    await spend(payer('guest'), PAYER_ROWS_PER_DAY.guest);
    await ledger.take(payer('guest'), 1, false);
    await rows.settled();
    expect(heard()).toHaveLength(2);
  });

  it('again a little later when the email did not go', async () => {
    const { ledger, spend, heard, rows } = counters();
    tellOperator.mockResolvedValueOnce(false);
    await spend(payer('guest'), PAYER_ROWS_PER_DAY.guest);
    await ledger.take(payer('guest'), 1, false);
    await ledger.take(payer('guest'), 1, false);
    await rows.settled();
    expect(heard()).toHaveLength(1);

    vi.setSystemTime(NOON + 5 * 60_000);
    await ledger.take(payer('guest'), 1, false);
    await rows.settled();
    await ledger.take(payer('guest'), 1, false);
    await rows.settled();
    expect(heard()).toHaveLength(2);
  });
});
