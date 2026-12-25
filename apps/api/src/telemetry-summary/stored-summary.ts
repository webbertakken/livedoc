// The scheduled run's part of the public summary (docs/specs/017-telemetry/telemetry.md "The stored summary"): the
// counted events are walked here and nowhere else, so what the walk costs follows the clock and never who asks.
import { telemetryDailyCountsSince } from '../db/telemetry';
import { telemetrySummaryMadeAt, writeTelemetrySummary } from '../db/telemetry-summary';
import type { Env } from '../types';
import { buildTelemetrySummary, telemetryQueryStart } from './build-summary';

// How long a stored summary stands before the scheduled run makes the next one.
export const TELEMETRY_SUMMARY_RENEWED_MS = 5 * 60_000;

/** Stores the summary anew where the stored one's time is over. `now` is the run's own minute. */
export async function renewTelemetrySummary(env: Env, now: number): Promise<void> {
  if (env.TELEMETRY_ENABLED !== 'true') return;
  const madeAt = await telemetrySummaryMadeAt(env);
  if (madeAt !== null && now - madeAt < TELEMETRY_SUMMARY_RENEWED_MS) return;
  const counts = await telemetryDailyCountsSince(env, telemetryQueryStart(now));
  const body = JSON.stringify(buildTelemetrySummary(now, counts));
  await writeTelemetrySummary(env, { generatedAt: now, body });
  console.info('[telemetry] summary.renewed', { counts: counts.length, characters: body.length });
}
