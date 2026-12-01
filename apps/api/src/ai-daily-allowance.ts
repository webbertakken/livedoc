// The AI daily allowance (docs/specs/007-editor/ai-assistance.md "Daily allowance"): the ceiling on what the model
// key can spend in a UTC day. Every admitted model request takes one unit from the caller's allowance (its account,
// or a guest's IP) and one from the deployment's total; once either is used up the request is refused.
import { sha256Hex, type AiDailyLimit } from '@livedoc/api-schema';
import { parsePositiveCap } from './positive-cap';
import type { Env } from './types';

/** The requests each allowance holds per UTC day; null leaves that allowance uncapped. */
export type AiDailyCaps = {
  perIp: number | null;
  perAccount: number | null;
  total: number | null;
};

/** Who is counted: a verified account by its id, a guest by its IP rate key (never its minted owner id). */
export type AiCaller = { kind: 'account'; id: string } | { kind: 'ip'; key: string };

export type AiDailyAnswer = { ok: true } | { ok: false; limit: AiDailyLimit };

type CapsEnv = Pick<
  Env,
  'AI_DAILY_REQUESTS_PER_IP' | 'AI_DAILY_REQUESTS_PER_ACCOUNT' | 'AI_DAILY_REQUESTS_TOTAL'
>;

export const aiDailyCaps = (env: CapsEnv): AiDailyCaps => ({
  perIp: parsePositiveCap(env.AI_DAILY_REQUESTS_PER_IP),
  perAccount: parsePositiveCap(env.AI_DAILY_REQUESTS_PER_ACCOUNT),
  total: parsePositiveCap(env.AI_DAILY_REQUESTS_TOTAL),
});

/** The UTC day `at` falls on, as `YYYY-MM-DD`: the allowances renew at midnight UTC. */
const utcDay = (at: number): string => new Date(at).toISOString().slice(0, 10);

const bucketOf = async (name: string): Promise<string> => sha256Hex(new TextEncoder().encode(name));

// One unit, only while the bucket is under its cap: the conditional upsert is a single statement, so two requests
// racing for the last unit cannot both have it. No row back means the cap refused.
const TAKE_SQL = `INSERT INTO ai_daily_usage (day, bucket, count) VALUES (?1, ?2, 1)
  ON CONFLICT (day, bucket) DO UPDATE SET count = count + 1 WHERE count < ?3
  RETURNING count`;

const GIVE_BACK_SQL = `UPDATE ai_daily_usage SET count = count - 1
  WHERE day = ?1 AND bucket = ?2 AND count > 0`;

async function take(env: Env, day: string, bucket: string, cap: number): Promise<boolean> {
  const row = await env.DB.prepare(TAKE_SQL).bind(day, bucket, cap).first<{ count: number }>();
  return row !== null;
}

/**
 * Takes one unit from the caller's allowance, then one from the total. When the total refuses, the caller's unit is
 * given back, so a refused request costs no allowance. Throws when D1 cannot count: an uncounted request never
 * reaches the model.
 */
export async function takeAiDailyAllowance(
  env: Env,
  caps: AiDailyCaps,
  caller: AiCaller,
  now: number,
): Promise<AiDailyAnswer> {
  const day = utcDay(now);
  const own =
    caller.kind === 'account'
      ? { limit: 'account' as const, cap: caps.perAccount, name: `account:${caller.id}` }
      : { limit: 'ip' as const, cap: caps.perIp, name: `ip:${caller.key}` };

  const ownBucket = own.cap === null ? null : await bucketOf(own.name);
  if (ownBucket !== null && !(await take(env, day, ownBucket, own.cap!))) {
    return { ok: false, limit: own.limit };
  }
  if (caps.total !== null && !(await take(env, day, await bucketOf('total'), caps.total))) {
    if (ownBucket !== null) await env.DB.prepare(GIVE_BACK_SQL).bind(day, ownBucket).run();
    return { ok: false, limit: 'total' };
  }
  return { ok: true };
}

/** Deletes every day before the one `cutoffMs` falls on, for the daily sweep. Answers the rows deleted. */
export async function deleteOldAiDailyUsage(env: Env, cutoffMs: number): Promise<number> {
  const result = await env.DB.prepare('DELETE FROM ai_daily_usage WHERE day < ?')
    .bind(utcDay(cutoffMs))
    .run();
  return result.meta.changes ?? 0;
}
