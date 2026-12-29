// The stored usage summary (docs/specs/017-telemetry/telemetry.md "The stored summary"): one row, the answer as it goes
// out.
import type { Env } from '../types';
import { writeOnceMore } from '../ask-once-more';

export async function readTelemetrySummaryBody(env: Env): Promise<string | null> {
  return env.DB.prepare('SELECT body FROM telemetry_summary WHERE id = 1').first<string>('body');
}

/** When (ms) the stored summary was made, or null while there is none. */
export async function telemetrySummaryMadeAt(env: Env): Promise<number | null> {
  return env.DB.prepare('SELECT generated_at FROM telemetry_summary WHERE id = 1').first<number>(
    'generated_at',
  );
}

export async function writeTelemetrySummary(
  env: Env,
  summary: { generatedAt: number; body: string },
): Promise<void> {
  const stored = env.DB.prepare(
    `INSERT INTO telemetry_summary (id, generated_at, body) VALUES (1, ?1, ?2)
     ON CONFLICT (id) DO UPDATE SET generated_at = ?1, body = ?2`,
  ).bind(summary.generatedAt, summary.body);
  await writeOnceMore(() => stored.run());
}
