// The one place that counts emails against a ceiling (docs/specs/014-identity/transactional-email.md "Ceilings").
// D1 counts, across every Cloudflare location: a rate limiter binding counts each location by itself and forgets
// after a minute.
import { sha256Hex } from '@livedoc/api-schema';
import type { Env } from '../types';

export type MailWindow = 'hour' | 'day' | 'month';

/** At most `most` mails in one UTC hour, day or month for what `name` says is counted. */
export type MailLimit = { name: string; per: MailWindow; most: number };

/** `full` names the limits that refused; `nextAt` (ms) is when every one of them is open again. */
export type MailAllowance = { ok: true } | { ok: false; full: string[]; nextAt: number };

type CountedLimit = MailLimit & { bucket: string; endsAt: number };

function windowEnd(per: MailWindow, now: number): number {
  const at = new Date(now);
  const [year, month, day] = [at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()];
  if (per === 'month') return Date.UTC(year, month + 1);
  if (per === 'day') return Date.UTC(year, month, day + 1);
  return Date.UTC(year, month, day, at.getUTCHours() + 1);
}

async function counted(limit: MailLimit, now: number): Promise<CountedLimit> {
  const bucket = await sha256Hex(new TextEncoder().encode(`${limit.per}:${limit.name}`));
  return { ...limit, bucket, endsAt: windowEnd(limit.per, now) };
}

// One from every limit, or from none while any of them is full. A single statement, so two requests racing for the
// last mail cannot both have it.
const TAKE_SQL = `WITH wanted AS (
    SELECT value ->> 'bucket' AS bucket, value ->> 'endsAt' AS ends_at, value ->> 'most' AS most FROM json_each(?1)
  )
  INSERT INTO mail_allowance (bucket, ends_at, count)
  SELECT bucket, ends_at, 1 FROM wanted
  WHERE NOT EXISTS (
    SELECT 1 FROM wanted AS w JOIN mail_allowance AS taken USING (bucket, ends_at) WHERE taken.count >= w.most
  )
  ON CONFLICT (bucket, ends_at) DO UPDATE SET count = count + 1
  RETURNING bucket`;

const FULL_SQL = `SELECT taken.bucket AS bucket
  FROM json_each(?1) AS w JOIN mail_allowance AS taken
    ON taken.bucket = w.value ->> 'bucket' AND taken.ends_at = w.value ->> 'endsAt'
  WHERE taken.count >= w.value ->> 'most'`;

async function fullLimits(env: Env, limits: CountedLimit[]): Promise<CountedLimit[]> {
  const { results } = await env.DB.prepare(FULL_SQL)
    .bind(JSON.stringify(limits))
    .all<{ bucket: string }>();
  const full = new Set(results.map((row) => row.bucket));
  return limits.filter((limit) => full.has(limit.bucket));
}

/**
 * Takes one mail from every limit, or none when any of them is full. Throws when D1 cannot count: an uncounted mail
 * never leaves.
 */
export async function takeMailAllowance(
  env: Env,
  limits: readonly MailLimit[],
  now: number,
): Promise<MailAllowance> {
  const wanted = await Promise.all(limits.map((limit) => counted(limit, now)));
  const { results } = await env.DB.prepare(TAKE_SQL)
    .bind(JSON.stringify(wanted))
    .all<{ bucket: string }>();
  if (results.length > 0 || wanted.length === 0) return { ok: true };
  const full = await fullLimits(env, wanted);
  return {
    ok: false,
    full: full.map((limit) => limit.name),
    nextAt: Math.max(...full.map((limit) => limit.endsAt)),
  };
}

const DOTLESS_DOMAINS = new Set(['gmail.com', 'googlemail.com']);

/**
 * The mailbox an address reaches, for counting only, never for sending: `Ann+news@` and `ann@` are one mailbox, and
 * so are `a.nn@` and `ann@` where Google delivers.
 */
export function mailboxOf(address: string): string {
  const lower = address.trim().toLowerCase();
  const at = lower.lastIndexOf('@');
  if (at < 1) return lower;
  const domain = lower.slice(at + 1);
  const untagged = lower.slice(0, at).replace(/(?<=.)\+.*$/, '');
  if (!DOTLESS_DOMAINS.has(domain)) return `${untagged}@${domain}`;
  return `${untagged.replaceAll('.', '')}@gmail.com`;
}

/** Deletes every window that ended before `now`, for the daily sweep. Answers the rows deleted. */
export async function deleteOldMailCounts(env: Env, now: number): Promise<number> {
  const result = await env.DB.prepare('DELETE FROM mail_allowance WHERE ends_at < ?')
    .bind(now)
    .run();
  return result.meta.changes ?? 0;
}
