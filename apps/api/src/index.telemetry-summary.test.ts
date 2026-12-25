import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TelemetrySummary } from '@livedoc/api-schema';
import { insertTelemetryEvents, telemetryDailyCountsSince } from './db/telemetry';
import worker from './index';
import { buildTelemetrySummary, telemetryQueryStart } from './telemetry-summary/build-summary';
import { TELEMETRY_SUMMARY_RENEWED_MS } from './telemetry-summary/stored-summary';
import { sqliteD1 } from './test-sqlite-d1';
import type { Env } from './types';

// The public summary on the whole worker, over SQLite with every migration (docs/specs/017-telemetry/telemetry.md
// "The stored summary"): the counters are walked by the scheduled run alone, whatever is asked and however often.
const ADDRESS = 'https://docs.test/api/telemetry/summary';
const NOW = Date.UTC(2026, 8, 25, 15, 30);
const DAY = 86_400_000;

let env: Env;
let sql: ReturnType<typeof sqliteD1>['sql'];
let walks: number;
let reads: number;
let edge: Map<string, Response>;

function ask(query = ''): Promise<Response> {
  return worker.fetch(new Request(`${ADDRESS}${query}`), env);
}

async function runMinute(now: number): Promise<void> {
  const pending: Promise<unknown>[] = [];
  await worker.scheduled({ cron: '* * * * *', scheduledTime: now, noRetry() {} }, env, {
    waitUntil: (work: Promise<unknown>) => pending.push(work),
  } as unknown as ExecutionContext);
  await Promise.all(pending);
}

const event = (type: string) => ({ category: 'Element', action: 'Added', type });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  for (const level of ['info', 'log', 'warn', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
  edge = new Map();
  vi.stubGlobal('caches', {
    default: {
      match: async (request: Request) => edge.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => void edge.set(request.url, response),
    },
  });
  ({ env, sql } = sqliteD1({ TELEMETRY_ENABLED: 'true' }));
  await insertTelemetryEvents(env, [event('Square'), event('Square'), event('Circle')], NOW);
  await insertTelemetryEvents(env, [event('Square')], NOW - 3 * DAY);
  await insertTelemetryEvents(env, [event('Square')], NOW - 40 * DAY);
  walks = 0;
  reads = 0;
  const prepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (query: string) => {
    if (/^\s*SELECT[\s\S]*\bFROM (events|event_counts)\b/i.test(query)) walks += 1;
    if (/^\s*SELECT/i.test(query)) reads += 1;
    return prepare(query);
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the public summary', () => {
  it('walks no counter, whatever word is added to its address', async () => {
    await runMinute(NOW);
    walks = 0;
    reads = 0;

    const statuses = new Set<number>();
    for (let i = 0; i < 100; i++) statuses.add((await ask(`?word=${i}`)).status);

    expect([...statuses]).toEqual([200]);
    expect(walks).toBe(0);
    // One kept answer for all of them, since no parameter changes it.
    expect(reads).toBe(1);
    expect(edge.size).toBe(1);
  });

  it('walks no counter while nothing is kept at the edge', async () => {
    await runMinute(NOW);
    walks = 0;

    for (let i = 0; i < 10; i++) {
      edge.clear();
      expect((await ask()).status).toBe(200);
    }

    expect(walks).toBe(0);
  });

  it('shows the numbers a walk over the same rows gives', async () => {
    const walked = buildTelemetrySummary(
      NOW,
      await telemetryDailyCountsSince(env, telemetryQueryStart(NOW)),
    );
    await runMinute(NOW);

    const shown = await (await ask()).json<TelemetrySummary>();

    expect(shown).toEqual(walked);
    expect(shown.windows.today.total).toBe(3);
    expect(shown.windows.last7.total).toBe(4);
    expect(shown.previousWindows?.last30.total).toBe(1);
  });

  it('is renewed once its time is over, and not before', async () => {
    await runMinute(NOW);
    await insertTelemetryEvents(env, [event('Square')], NOW);
    const today = async () => {
      edge.clear();
      return (await (await ask()).json<TelemetrySummary>()).windows.today.total;
    };

    await runMinute(NOW + TELEMETRY_SUMMARY_RENEWED_MS - 60_000);
    expect(await today()).toBe(3);

    await runMinute(NOW + TELEMETRY_SUMMARY_RENEWED_MS);
    expect(await today()).toBe(4);
  });

  it('asks to come back while none is stored, and walks nothing', async () => {
    const answer = await ask();

    expect(answer.status).toBe(503);
    expect(answer.headers.get('Retry-After')).toBe('60');
    expect(await answer.json()).toEqual({ error: 'summary_not_ready' });
    expect(walks).toBe(0);
    expect(edge.size).toBe(0);
  });

  it('keeps the last one when a renewal fails, and says so', async () => {
    await runMinute(NOW);
    const failing = env.DB.prepare;
    env.DB.prepare = (query: string) => {
      if (/FROM (events|event_counts)\b/.test(query)) throw new Error('D1_ERROR: overloaded');
      return failing(query);
    };

    await runMinute(NOW + TELEMETRY_SUMMARY_RENEWED_MS);

    expect((await ask()).status).toBe(200);
    expect(console.error).toHaveBeenCalledWith(
      '[telemetry] summary renewal failed',
      expect.any(Error),
    );
  });

  it('stores nothing where telemetry is off', async () => {
    env.TELEMETRY_ENABLED = undefined;

    await runMinute(NOW);

    expect(walks).toBe(0);
    expect(sql.prepare('SELECT COUNT(*) AS n FROM telemetry_summary').get()).toEqual({ n: 0 });
  });
});
