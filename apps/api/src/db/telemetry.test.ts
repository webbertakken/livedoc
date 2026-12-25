import { describe, expect, it } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import {
  deleteOldEvents,
  EVENT_COUNTS_PER_DAY,
  insertTelemetryEvents,
  telemetryDailyCountsSince,
} from './telemetry';

// docs/specs/017-telemetry/telemetry.md "What is stored": one counter for each event of a day.

const NOW = Date.UTC(2026, 11, 20, 12);
const DAY = 86_400_000;
const event = (type: string | null) => ({ category: 'Element', action: 'Added', type });

describe('telemetry’s counters', () => {
  it('hold one row for an event of a day, however often it happens', async () => {
    const { env, sql } = sqliteD1();
    for (let i = 0; i < 3; i++)
      await insertTelemetryEvents(env, [event('Square'), event('Square'), event(null)], NOW + i);
    await insertTelemetryEvents(env, [event('Square')], NOW + DAY);
    expect(sql.prepare('SELECT COUNT(*) AS n FROM event_counts').get()!.n).toBe(3);
    expect(await telemetryDailyCountsSince(env, NOW)).toEqual([
      { day: '2026-12-20', category: 'Element', action: 'Added', type: null, count: 3 },
      { day: '2026-12-20', category: 'Element', action: 'Added', type: 'Square', count: 6 },
      { day: '2026-12-21', category: 'Element', action: 'Added', type: 'Square', count: 1 },
    ]);
  });

  it('take no more kinds of event in a day than its ceiling, and count on for those there are', async () => {
    const { env, sql } = sqliteD1();
    const count = (query: string) => Number(sql.prepare(query).get()!.n);
    await insertTelemetryEvents(env, [event('Square')], NOW);
    for (let sent = 0; sent < EVENT_COUNTS_PER_DAY + 500; sent += 100)
      await insertTelemetryEvents(
        env,
        Array.from({ length: 100 }, (_, i) => event(`made-up-${sent + i}`)),
        NOW,
      );
    await insertTelemetryEvents(env, [event('Square')], NOW);
    expect(count('SELECT COUNT(*) AS n FROM event_counts')).toBe(EVENT_COUNTS_PER_DAY);
    expect(count("SELECT count AS n FROM event_counts WHERE type = 'Square'")).toBe(2);
  });

  it('are let go of by the day', async () => {
    const { env } = sqliteD1();
    await insertTelemetryEvents(env, [event('Square')], NOW - 2 * DAY);
    await insertTelemetryEvents(env, [event('Square')], NOW);
    expect(await deleteOldEvents(env, NOW - DAY)).toBe(1);
    expect(await telemetryDailyCountsSince(env, 0)).toHaveLength(1);
  });
});
