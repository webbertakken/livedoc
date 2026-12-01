import { describe, expect, it } from 'vitest';
import {
  aiDailyCaps,
  deleteOldAiDailyUsage,
  takeAiDailyAllowance,
  type AiDailyCaps,
} from './ai-daily-allowance';
import { sqliteD1 } from './test-sqlite-d1';

// docs/specs/007-editor/ai-assistance.md "Daily allowance".

const NOON = Date.UTC(2026, 11, 3, 12);
const NEXT_DAY = Date.UTC(2026, 11, 4, 0, 0, 1);
const GUEST = { kind: 'ip', key: '203.0.113.7' } as const;
const OTHER_GUEST = { kind: 'ip', key: '198.51.100.9' } as const;
const ACCOUNT = { kind: 'account', id: 'acct_1' } as const;

const caps = (over: Partial<AiDailyCaps> = {}): AiDailyCaps => ({
  perIp: 2,
  perAccount: 3,
  total: 10,
  ...over,
});

describe('aiDailyCaps', () => {
  it('reads each cap from its worker var', () => {
    expect(
      aiDailyCaps({
        AI_DAILY_REQUESTS_PER_IP: '20',
        AI_DAILY_REQUESTS_PER_ACCOUNT: '100',
        AI_DAILY_REQUESTS_TOTAL: '500',
      }),
    ).toEqual({ perIp: 20, perAccount: 100, total: 500 });
  });

  it('leaves a cap off when its var is unset, empty or not positive', () => {
    expect(
      aiDailyCaps({ AI_DAILY_REQUESTS_PER_IP: '', AI_DAILY_REQUESTS_PER_ACCOUNT: '0' }),
    ).toEqual({ perIp: null, perAccount: null, total: null });
  });
});

describe('takeAiDailyAllowance', () => {
  it('admits a guest until its IP allowance is used up', async () => {
    const { env } = sqliteD1();

    const answers = [];
    for (let i = 0; i < 3; i++) answers.push(await takeAiDailyAllowance(env, caps(), GUEST, NOON));

    expect(answers).toEqual([{ ok: true }, { ok: true }, { ok: false, limit: 'ip' }]);
  });

  it('counts each IP apart', async () => {
    const { env } = sqliteD1();
    await takeAiDailyAllowance(env, caps(), GUEST, NOON);
    await takeAiDailyAllowance(env, caps(), GUEST, NOON);

    expect(await takeAiDailyAllowance(env, caps(), OTHER_GUEST, NOON)).toEqual({ ok: true });
  });

  it('holds an account to the account allowance, not the IP one', async () => {
    const { env } = sqliteD1();

    const answers = [];
    for (let i = 0; i < 4; i++)
      answers.push(await takeAiDailyAllowance(env, caps(), ACCOUNT, NOON));

    expect(answers.map((a) => a.ok)).toEqual([true, true, true, false]);
    expect(answers[3]).toEqual({ ok: false, limit: 'account' });
  });

  it('refuses everyone once the total is used up', async () => {
    const { env } = sqliteD1();
    const tight = caps({ total: 2 });
    await takeAiDailyAllowance(env, tight, GUEST, NOON);
    await takeAiDailyAllowance(env, tight, ACCOUNT, NOON);

    expect(await takeAiDailyAllowance(env, tight, OTHER_GUEST, NOON)).toEqual({
      ok: false,
      limit: 'total',
    });
  });

  it("gives the caller's unit back when the total refuses", async () => {
    const { env } = sqliteD1();
    const tight = caps({ total: 1 });
    await takeAiDailyAllowance(env, tight, ACCOUNT, NOON);
    await takeAiDailyAllowance(env, tight, GUEST, NOON);

    const roomier = caps({ total: 10 });
    const answers = [
      await takeAiDailyAllowance(env, roomier, GUEST, NOON),
      await takeAiDailyAllowance(env, roomier, GUEST, NOON),
    ];

    expect(answers).toEqual([{ ok: true }, { ok: true }]);
  });

  it('never counts a request its own allowance refused against the total', async () => {
    const { env } = sqliteD1();
    const tight = caps({ perIp: 1, total: 2 });
    await takeAiDailyAllowance(env, tight, GUEST, NOON);
    for (let i = 0; i < 5; i++) await takeAiDailyAllowance(env, tight, GUEST, NOON);

    expect(await takeAiDailyAllowance(env, tight, OTHER_GUEST, NOON)).toEqual({ ok: true });
  });

  it('renews every allowance at midnight UTC', async () => {
    const { env } = sqliteD1();
    const tight = caps({ perIp: 1, total: 1 });
    await takeAiDailyAllowance(env, tight, GUEST, NOON);

    expect(await takeAiDailyAllowance(env, tight, GUEST, NEXT_DAY)).toEqual({ ok: true });
  });

  it('admits without counting when no cap is set', async () => {
    const { env, sql } = sqliteD1();

    const answer = await takeAiDailyAllowance(
      env,
      { perIp: null, perAccount: null, total: null },
      GUEST,
      NOON,
    );

    expect(answer).toEqual({ ok: true });
    expect(sql.prepare('SELECT COUNT(*) AS n FROM ai_daily_usage').get()).toEqual({ n: 0 });
  });

  it('stores neither the address nor the account id in the clear', async () => {
    const { env, sql } = sqliteD1();
    await takeAiDailyAllowance(env, caps(), GUEST, NOON);
    await takeAiDailyAllowance(env, caps(), ACCOUNT, NOON);

    const stored = JSON.stringify(sql.prepare('SELECT * FROM ai_daily_usage').all());

    expect(stored).not.toContain(GUEST.key);
    expect(stored).not.toContain(ACCOUNT.id);
  });
});

describe('deleteOldAiDailyUsage', () => {
  it('deletes the days before the cutoff and keeps the rest', async () => {
    const { env, sql } = sqliteD1();
    const twoDaysAgo = NOON - 2 * 86_400_000;
    const yesterday = NOON - 86_400_000;
    await takeAiDailyAllowance(env, caps(), GUEST, twoDaysAgo);
    await takeAiDailyAllowance(env, caps(), GUEST, yesterday);
    await takeAiDailyAllowance(env, caps(), GUEST, NOON);

    const deleted = await deleteOldAiDailyUsage(env, yesterday);

    expect(deleted).toBe(2);
    expect(sql.prepare('SELECT DISTINCT day FROM ai_daily_usage ORDER BY day').all()).toEqual([
      { day: '2026-12-02' },
      { day: '2026-12-03' },
    ]);
  });
});
