// Telemetry's counters (docs/specs/017-telemetry/telemetry.md "What is stored"). Anonymous: a UTC day, the three-field
// vocabulary and how often it happened. No owner, no address, no moment.

import type { Env } from '../types';

/**
 * The most distinct events one day holds (docs/specs/016-platform/kept-bytes.md): over ten times the busiest day seen.
 * An event's type is the caller's to choose, so without an end a stranger could fill the database with made-up ones.
 */
export const EVENT_COUNTS_PER_DAY = 3_000;

type StoredEvent = { category: string; action: string; type: string | null };

/** Counts events on the day of `ts`. Past the day's ceiling a new kind of event is left out; a known one counts on. */
export async function insertTelemetryEvents(
  env: Pick<Env, 'DB'>,
  events: readonly StoredEvent[],
  ts: number,
): Promise<void> {
  if (events.length === 0) return;
  const counts = new Map<
    string,
    { category: string; action: string; type: string; count: number }
  >();
  for (const { category, action, type } of events) {
    const key = JSON.stringify([category, action, type]);
    const counted = counts.get(key) ?? { category, action, type: type ?? '', count: 0 };
    counts.set(key, { ...counted, count: counted.count + 1 });
  }
  await env.DB.prepare(
    `INSERT INTO event_counts (day, category, action, type, count)
     SELECT date(?1 / 1000, 'unixepoch'), e.value ->> 'category', e.value ->> 'action', e.value ->> 'type',
            e.value ->> 'count'
       FROM json_each(?2) e
      WHERE EXISTS (SELECT 1 FROM event_counts c
                     WHERE c.day = date(?1 / 1000, 'unixepoch') AND c.category = e.value ->> 'category'
                       AND c.action = e.value ->> 'action' AND c.type = e.value ->> 'type')
         OR (SELECT COUNT(*) FROM event_counts WHERE day = date(?1 / 1000, 'unixepoch')) + e.key < ?3
     ON CONFLICT (day, category, action, type) DO UPDATE SET count = count + excluded.count`,
  )
    .bind(ts, JSON.stringify([...counts.values()]), EVENT_COUNTS_PER_DAY)
    .run();
}

/**
 * Retention: drops the days that ended before `cutoffMs`, daily, twice the dashboard's longest window. Answers the rows
 * deleted, for the sweep's log line.
 */
export async function deleteOldEvents(env: Env, cutoffMs: number): Promise<number> {
  const result = await env.DB.prepare(
    `DELETE FROM event_counts WHERE day < date(? / 1000, 'unixepoch')`,
  )
    .bind(cutoffMs)
    .run();
  return result.meta.changes ?? 0;
}

/**
 * Each event's count for each UTC day from the day of `since`: the dashboard's one query. The volume line, the
 * categories' and metrics' trends and the windows' counts are all folded from these rows (routes/telemetry.ts), so a
 * window covers exactly the days its trend shows. A day without events has no row: the caller fills it in.
 */
export async function telemetryDailyCountsSince(
  env: Env,
  since: number,
): Promise<(StoredEvent & { day: string; count: number })[]> {
  const result = await env.DB.prepare(
    `SELECT day, category, action, NULLIF(type, '') AS type, count
       FROM event_counts
      WHERE day >= date(? / 1000, 'unixepoch')
      ORDER BY day ASC`,
  )
    .bind(since)
    .all<StoredEvent & { day: string; count: number }>();
  return result.results ?? [];
}
