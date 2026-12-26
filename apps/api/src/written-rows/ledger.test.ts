import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindTestRowLedgers } from '../test-rows-ledger';
import type { Env } from '../types';
import {
  EARLY_WARNING_ROWS,
  GROUP_GRACE_ROWS,
  GROUP_ROWS_PER_DAY,
  GROUP_STOPS_AT_ROWS,
  HELD_PAUSE_MS,
  HELD_ROWS_MAX,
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
    await ledger.settle(who, 0, much);
    await rows.settled();
  };
  const heard = () =>
    tellOperator.mock.calls.map(
      (call) => (call as unknown as [Env, { subject: string }])[1].subject,
    );
  return { rows, ledger, spend, heard };
}

describe('one payer', () => {
  it('has rows that are gone already counted whatever the answer', async () => {
    const { ledger, rows, spend } = counters();
    const who = payer('guest');
    expect(await ledger.spend(who, 10)).toEqual({ ok: true });
    expect(rows.used('guest:k0')).toBe(10);

    await spend(who, PAYER_ROWS_PER_DAY.guest);
    expect(await ledger.spend(who, 10)).toEqual({ ok: true });
    await spend(who, PAYER_GRACE_ROWS);
    expect(await ledger.spend(who, 10)).toEqual({ ok: false, until: MIDNIGHT });
    expect(rows.used('guest:k0')).toBe(PAYER_ROWS_PER_DAY.guest + PAYER_GRACE_ROWS + 30);
  });

  it('takes rows up to its ceiling and is refused until the next UTC day', async () => {
    const { ledger, spend } = counters();
    const who = payer('guest');
    await spend(who, PAYER_ROWS_PER_DAY.guest - 10);

    expect(await ledger.take(who, 11, 'change')).toEqual({ ok: false, until: MIDNIGHT });
    expect(await ledger.take(who, 10, 'change')).toEqual({ ok: true });
    await ledger.settle(who, 10, 10);
    expect(await ledger.take(who, 1, 'change')).toEqual({ ok: false, until: MIDNIGHT });

    vi.setSystemTime(MIDNIGHT);
    expect(await ledger.take(who, 1_000, 'change')).toEqual({ ok: true });
  });

  it('gives the last rows to one of two who ask at the same moment', async () => {
    const { ledger, spend } = counters();
    const who = payer('account');
    await spend(who, PAYER_ROWS_PER_DAY.account - 100);

    const answers = await Promise.all([
      ledger.take(who, 80, 'change'),
      ledger.take(who, 80, 'change'),
    ]);

    // The other's rows are only held: in a moment there may be room.
    expect(answers).toEqual([{ ok: true }, { ok: false, until: NOON + HELD_PAUSE_MS }]);
  });

  it('gets back what it took and did not write', async () => {
    const { ledger, spend, rows } = counters();
    const who = payer('guest');
    await spend(who, PAYER_ROWS_PER_DAY.guest - 100);
    await ledger.take(who, 100, 'change');

    await ledger.settle(who, 100, 10);
    await rows.settled();

    expect(rows.used('guest:k0')).toBe(PAYER_ROWS_PER_DAY.guest - 90);
    expect((await ledger.take(who, 90, 'change')).ok).toBe(true);
  });

  it('holds no more at once than the largest change writes, but for a copy of what is stored', async () => {
    const { ledger } = counters();
    const who = payer('account');
    expect((await ledger.take(who, HELD_ROWS_MAX, 'change')).ok).toBe(true);
    expect(await ledger.take(who, 1, 'change')).toEqual({ ok: false, until: NOON + HELD_PAUSE_MS });
    expect((await ledger.take(who, HELD_ROWS_MAX, 'known')).ok).toBe(true);
    await ledger.settle(who, 2 * HELD_ROWS_MAX, 0);
    expect((await ledger.take(who, HELD_ROWS_MAX, 'change')).ok).toBe(true);
  });

  it('has a grace beyond the ceiling for what goes on, and an end to it', async () => {
    const { ledger, spend } = counters();
    const who = payer('guest');
    await spend(who, PAYER_ROWS_PER_DAY.guest);

    expect((await ledger.take(who, 1, 'change')).ok).toBe(false);
    expect((await ledger.take(who, PAYER_GRACE_ROWS, 'goes-on')).ok).toBe(true);
    expect((await ledger.take(who, 1, 'goes-on')).ok).toBe(false);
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

    expect((await site.ledger.take(payer('guest'), 1, 'change')).ok).toBe(false);
    expect((await site.ledger.take(payer('guest'), 1, 'goes-on')).ok).toBe(true);
    expect((await site.ledger.take(payer('new-account'), 1, 'change')).ok).toBe(true);
    expect((await site.ledger.take(payer('account'), 1, 'change')).ok).toBe(true);
  });

  it('holds all new accounts to one ceiling, and older ones not', async () => {
    const site = counters();
    await crowd(site, 'new-account', GROUP_ROWS_PER_DAY['new-account']);

    expect((await site.ledger.take(payer('new-account'), 1, 'change')).ok).toBe(false);
    expect((await site.ledger.take(payer('account'), 1, 'change')).ok).toBe(true);
  });

  it('stops guests, then new accounts, then every account, and never the operator', async () => {
    const site = counters();
    const { take } = site.ledger;
    const goesOn = async () => ({
      guest: (await take(payer('guest'), 1, 'change')).ok,
      'new-account': (await take(payer('new-account'), 1, 'change')).ok,
      account: (await take(payer('account'), 1, 'change')).ok,
      operator: (await take(payer('operator'), 50_000_000, 'change')).ok,
    });
    await site.spend(payer('account', 9), GROUP_STOPS_AT_ROWS.guest);
    const before = await take(payer('guest'), 1, 'change');
    expect(before.ok).toBe(false);
    expect((await take(payer('new-account'), 1, 'change')).ok).toBe(true);

    await site.spend(
      payer('account', 9),
      GROUP_STOPS_AT_ROWS['new-account'] - GROUP_STOPS_AT_ROWS.guest,
    );
    expect((await take(payer('new-account', 2), 1, 'change')).ok).toBe(false);
    expect((await take(payer('account'), 1, 'change')).ok).toBe(true);

    await site.spend(
      payer('account', 9),
      GROUP_STOPS_AT_ROWS.account - GROUP_STOPS_AT_ROWS['new-account'],
    );
    expect(await goesOn()).toMatchObject({ account: true, operator: true });
    // The account above still had its lot; one that asks everybody's counter is refused.
    expect((await take(payer('account', 3), 1, 'change')).ok).toBe(false);
    expect((await take(payer('account', 3), GROUP_GRACE_ROWS / 2, 'goes-on')).ok).toBe(true);
    expect((await take(payer('operator'), 1, 'change')).ok).toBe(true);
  });

  it('have back at once what was held and not written, but for a small lot', async () => {
    const { ledger, rows } = counters();
    await ledger.take(payer('guest'), HELD_ROWS_MAX, 'change');
    expect(rows.everyone().usedToday()).toBeGreaterThanOrEqual(HELD_ROWS_MAX);

    await ledger.settle(payer('guest'), HELD_ROWS_MAX, 0);
    await rows.settled();

    expect(rows.everyone().usedToday()).toBeLessThanOrEqual(2_000);
  });

  it('are told to wait a moment, not a day, where rows are only held', async () => {
    const { ledger, rows } = counters();
    const holders = GROUP_ROWS_PER_DAY.guest / HELD_ROWS_MAX;
    for (let n = 1; n <= holders; n++)
      await ledger.take(payer('guest', n), HELD_ROWS_MAX, 'change');

    const held = await ledger.take(payer('guest'), 200_000, 'change');
    expect(held).toEqual({ ok: false, until: NOON + HELD_PAUSE_MS });
    expect(tellOperator).not.toHaveBeenCalled();

    for (let n = 1; n <= holders; n++) await ledger.settle(payer('guest', n), HELD_ROWS_MAX, 0);
    await rows.settled();
    expect((await ledger.take(payer('guest'), 200_000, 'change')).ok).toBe(true);
  });

  // Each of them writes all he may, a sheet's part at a time, until everybody's day is closed.
  const closeTheDay = async (group: PayerGroup): Promise<number> => {
    const { ledger, rows } = counters();
    for (let n = 1; ; n++) {
      for (let part = 25_000; part >= 1_000;) {
        if ((await ledger.take(payer(group, n), part, 'change')).ok) {
          await ledger.settle(payer(group, n), part, part);
          await rows.settled();
        } else part /= 5;
      }
      if (!(await ledger.take(payer(group), 100, 'change')).ok) return n;
    }
  };

  it('take many strangers to close the day', async () => {
    expect(await closeTheDay('guest')).toBeGreaterThanOrEqual(40);
    expect(await closeTheDay('new-account')).toBeGreaterThanOrEqual(40);
    expect(await closeTheDay('account')).toBeGreaterThanOrEqual(80);
  });

  it('gives back what a payer took in advance once it rests', async () => {
    const { ledger, rows } = counters();
    await ledger.take(payer('guest'), 10, 'change');
    await ledger.settle(payer('guest'), 10, 10);
    expect(rows.everyone().usedToday()).toBeGreaterThan(10);

    await vi.advanceTimersByTimeAsync(10_000);
    await rows.settled();

    expect(rows.everyone().usedToday()).toBe(10);
  });
});

describe('what counting costs', () => {
  it('writes a row for thousands counted, and forgets nothing it wrote ahead', async () => {
    const { spend, rows } = counters();
    const who = payer('guest');
    for (let i = 0; i < 1_000; i++) await spend(who, 50);
    expect(rows.storageWrites()).toBeLessThan(30);

    // Evicted without a word: it comes back with a count that is not too low, and at most a step too high.
    rows.forget('guest:k0');
    expect(rows.used('guest:k0')).toBeGreaterThanOrEqual(50_000);
    expect(rows.used('guest:k0')).toBeLessThanOrEqual(55_000);
    await spend(who, 1);
  });

  it('stores the count as it is once it rests', async () => {
    const { ledger, rows } = counters();
    await ledger.settle(payer('guest'), 0, 7);
    await vi.advanceTimersByTimeAsync(10_000);

    rows.forget('guest:k0');

    expect(rows.used('guest:k0')).toBe(7);
  });
});

describe('when the counter cannot be asked', () => {
  it('stops guests and new accounts for a moment, and lets older accounts and the operator go on', async () => {
    const { ledger, rows } = counters();
    rows.offline.all = true;

    expect(await ledger.take(payer('guest'), 1, 'change')).toEqual({
      ok: false,
      until: NOON + 30_000,
    });
    expect((await ledger.take(payer('new-account'), 1, 'change')).ok).toBe(false);
    expect((await ledger.take(payer('account'), 1, 'change')).ok).toBe(true);
    expect((await ledger.take(payer('operator'), 1, 'change')).ok).toBe(true);
    expect(await ledger.settle(payer('guest'), 0, 5)).toBe(false);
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
    for (let i = 0; i < 5; i++) await ledger.take(payer('guest'), 1, 'change');
    await rows.settled();
    expect(heard()).toEqual(['A guest network reached its ceiling for today']);

    vi.setSystemTime(MIDNIGHT + 1);
    await spend(payer('guest'), PAYER_ROWS_PER_DAY.guest);
    await ledger.take(payer('guest'), 1, 'change');
    await rows.settled();
    expect(heard()).toHaveLength(2);
  });

  it('again a little later when the email did not go', async () => {
    const { ledger, spend, heard, rows } = counters();
    tellOperator.mockResolvedValueOnce(false);
    await spend(payer('guest'), PAYER_ROWS_PER_DAY.guest);
    await ledger.take(payer('guest'), 1, 'change');
    await ledger.take(payer('guest'), 1, 'change');
    await rows.settled();
    expect(heard()).toHaveLength(1);

    vi.setSystemTime(NOON + 5 * 60_000);
    await ledger.take(payer('guest'), 1, 'change');
    await rows.settled();
    await ledger.take(payer('guest'), 1, 'change');
    await rows.settled();
    expect(heard()).toHaveLength(2);
  });
});
