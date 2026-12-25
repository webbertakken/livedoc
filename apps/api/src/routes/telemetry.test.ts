import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { db, stored } = vi.hoisted(() => ({
  db: { telemetryDailyCountsSince: vi.fn() },
  stored: { readTelemetrySummaryBody: vi.fn() },
}));
vi.mock('../db/telemetry', () => db);
vi.mock('../db/telemetry-summary', () => stored);

import type { TelemetrySummary } from '@livedoc/api-schema';
import type { Env } from '../types';
import type { RouteContext } from './context';
import { handleTelemetry } from './telemetry';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 8, 25, 15, 30);
const MIDNIGHT = Date.UTC(2026, 8, 25);

const ctx = (origin: string, env: Partial<Env>) => {
  const url = new URL('/api/telemetry/summary', origin);
  return {
    request: new Request(url),
    env: env as Env,
    url,
    segments: ['api', 'telemetry', 'summary'],
  } as unknown as RouteContext;
};

describe('handleTelemetry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    db.telemetryDailyCountsSince
      .mockReset()
      .mockResolvedValue([
        { day: '2026-09-25', category: 'Element', action: 'Added', type: 'Square', count: 1 },
      ]);
    stored.readTelemetrySummaryBody.mockReset().mockResolvedValue('{"enabled":true}');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // No schedule runs on a developer's machine, and `caches` is not asked.
  it('counts at once on localhost, one series before the series start', async () => {
    const res = await handleTelemetry(ctx('http://localhost', { TELEMETRY_ENABLED: 'true' }));

    expect(db.telemetryDailyCountsSince).toHaveBeenCalledTimes(1);
    // 30 days of series plus the 30 before, for the last-30 trend arrow.
    expect(db.telemetryDailyCountsSince.mock.calls[0]![1]).toBe(MIDNIGHT - 59 * DAY);
    expect((await res.json<TelemetrySummary>()).windows.today.total).toBe(1);
  });

  // docs/specs/015-api/api.md "Caching": storing the summary is best effort.
  it('still answers when the edge cache refuses the put, and logs it', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('caches', {
      default: {
        match: async () => undefined,
        put: async () => {
          throw new Error('cache down');
        },
      },
    });

    const res = await handleTelemetry(ctx('https://docs.nu', { TELEMETRY_ENABLED: 'true' }));

    expect(res.status).toBe(200);
    expect(error).toHaveBeenCalledWith('[telemetry] summary cache put failed', expect.any(Error));
  });

  it('answers disabled without touching D1', async () => {
    const res = await handleTelemetry(ctx('https://docs.nu', {}));

    expect(await res.json()).toEqual({ enabled: false });
    expect(db.telemetryDailyCountsSince).not.toHaveBeenCalled();
    expect(stored.readTelemetrySummaryBody).not.toHaveBeenCalled();
  });
});
