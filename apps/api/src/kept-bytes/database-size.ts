// The size of the shared database, watched each minute (docs/specs/016-platform/kept-bytes.md "Webber hears of it").
// D1 says it with every answer, so watching costs the one small read that asks for the days behind it.
import { utcDayOf } from '../worker-issues/utc-day';
import { tellOperator } from '../worker-issues/operator-notice';
import type { Env } from '../types';
import {
  CLOSED_TO_EVERYONE_SHARE,
  CLOSED_TO_GUESTS_SHARE,
  DATABASE_MAX_BYTES,
  syncKeptLimits,
} from './kept-limits';

const MB = 1_000_000;

/** The shares of the database's ceiling the operator is told of, each once on the way up. */
export const SIZE_MARKS = [0.05, 0.1, 0.2, 0.3, 0.4, 0.55, 0.7, 0.85, 0.95] as const;

/** A day is told of when it adds this much and five times the days before it. */
export const DAY_GROWTH_TOLD_BYTES = 50 * MB;
export const DAY_GROWTH_TOLD_TIMES = 5;

// The days a normal day is read from, and how long a day's row is kept.
const DAYS_BEFORE = 7;
export const DATABASE_SIZES_KEPT_DAYS = 90;
// A day's row follows the size this closely, so a quiet minute writes nothing.
const SIZE_STEP_BYTES = MB;

type Day = {
  day: string;
  first_bytes: number;
  last_bytes: number;
  mark: number;
  growth_told: number;
};

const highestMark = (bytes: number): number =>
  Math.max(0, ...SIZE_MARKS.filter((mark) => bytes >= mark * DATABASE_MAX_BYTES));

const megabytes = (bytes: number): string => `${Math.round(bytes / MB).toLocaleString('en-GB')} MB`;
const percent = (share: number): string => `${Math.round(share * 100)} percent`;

/** What a day before this one added at most: the measure of a normal day. */
const normalGrowth = (before: readonly Day[]): number =>
  Math.max(0, ...before.map((day) => day.last_bytes - day.first_bytes));

function sizePoints(bytes: number): string[] {
  return [
    `It holds ${megabytes(bytes)} of the ${megabytes(DATABASE_MAX_BYTES)} Cloudflare allows.`,
    `Past ${percent(CLOSED_TO_GUESTS_SHARE)} guests can add nothing large, and past ${percent(CLOSED_TO_EVERYONE_SHARE)} nobody can. Signing in, saving, sharing and deleting go on.`,
    'Who keeps the most: SELECT * FROM kept_owners ORDER BY bytes DESC LIMIT 20.',
    "What guests added today: SELECT * FROM mail_allowance WHERE bucket LIKE 'kept:%' ORDER BY count DESC LIMIT 20.",
  ];
}

/** One look at the database's size: the ceilings follow it, its day is written down, and the operator hears of it. */
export async function watchDatabaseSize(env: Env, now: number): Promise<void> {
  const today = utcDayOf(now);
  const read = await env.DB.prepare(
    `SELECT day, first_bytes, last_bytes, mark, growth_told FROM database_sizes
      ORDER BY day DESC LIMIT ${DAYS_BEFORE + 1}`,
  ).all<Day>();
  const bytes = read.meta.size_after;
  if (!Number.isFinite(bytes)) return;
  await syncKeptLimits(env, bytes);

  const latest = read.results[0];
  const row = latest?.day === today ? latest : null;
  const before = read.results.filter((day) => day.day !== today);
  const first = row?.first_bytes ?? latest?.last_bytes ?? bytes;
  const mark = highestMark(bytes);
  const passed = mark > (latest?.mark ?? 0);
  const grown = bytes - first;
  const normal = normalGrowth(before);
  const fast =
    !row?.growth_told && grown > DAY_GROWTH_TOLD_BYTES && grown > DAY_GROWTH_TOLD_TIMES * normal;
  if (
    row &&
    !passed &&
    !fast &&
    mark === row.mark &&
    Math.abs(bytes - row.last_bytes) < SIZE_STEP_BYTES
  )
    return;

  // Written before it is told, and only from what was read: of two looks at once one tells.
  const written = await env.DB.prepare(
    `INSERT INTO database_sizes (day, first_bytes, last_bytes, mark, growth_told) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (day) DO UPDATE SET last_bytes = excluded.last_bytes, mark = excluded.mark,
       growth_told = MAX(growth_told, excluded.growth_told)
      WHERE mark = ?6 AND growth_told = ?7`,
  )
    .bind(today, first, bytes, mark, fast ? 1 : 0, row?.mark ?? 0, row?.growth_told ?? 0)
    .run();
  if (!written.meta.changes) return;
  console.info(`[kept-bytes] database_size bytes=${bytes} grown=${grown} mark=${mark}`);

  if (passed)
    await tellOperator(
      env,
      {
        subject: `The database of LiveDoc is past ${percent(mark)}`,
        what: `The database that holds everybody's sign-ins and documents passed ${percent(mark)} of what it can hold.`,
        points: sizePoints(bytes),
      },
      now,
    );
  if (fast)
    await tellOperator(
      env,
      {
        subject: `The database of LiveDoc grew by ${megabytes(grown)} today`,
        what: `That is far more than a normal day: the busiest of the last ${DAYS_BEFORE} days added ${megabytes(normal)}.`,
        points: sizePoints(bytes),
      },
      now,
    );
}

/** Deletes the days before `cutoff` (ms). Answers the rows deleted. */
export async function deleteOldDatabaseSizes(env: Env, cutoff: number): Promise<number> {
  const result = await env.DB.prepare('DELETE FROM database_sizes WHERE day < ?')
    .bind(utcDayOf(cutoff))
    .run();
  return result.meta.changes ?? 0;
}
