// /api/telemetry/summary: the public usage dashboard's data (docs/specs/017-telemetry/telemetry.md).

import { isLoopbackHostname } from '@livedoc/api-schema';
import { telemetryDailyCountsSince } from '../db/telemetry';
import { readTelemetrySummaryBody } from '../db/telemetry-summary';
import { CORS_HEADERS, json, notFound } from '../responses';
import { buildTelemetrySummary, telemetryQueryStart } from '../telemetry-summary/build-summary';
import type { RouteContext } from './context';

const SUMMARY_PATH = '/api/telemetry/summary';
// How long the edge and a browser keep the stored summary.
const KEPT_S = 60;
// The scheduled run comes every minute, and the first one stores a summary.
const NOT_READY_RETRY_S = 60;

// Open to anybody, so a request never counts events: it reads the summary the scheduled run stored
// (telemetry-summary/stored-summary.ts), through the edge cache. Off unless TELEMETRY_ENABLED.
export async function handleTelemetry(ctx: RouteContext): Promise<Response> {
  const { request, env, url, segments } = ctx;
  if (!(segments[1] === 'telemetry' && segments[2] === 'summary' && segments.length === 3)) {
    return notFound();
  }
  if (request.method !== 'GET') return notFound();
  if (env.TELEMETRY_ENABLED !== 'true') return json({ enabled: false });
  // On a developer's machine no schedule runs, and each event should show at once.
  if (isLoopbackHostname(url.hostname)) {
    const now = Date.now();
    const counts = await telemetryDailyCountsSince(env, telemetryQueryStart(now));
    return json(buildTelemetrySummary(now, counts));
  }

  // The key holds nothing the asker chose: no parameter changes the answer (docs/specs/015-api/api.md "Caching").
  const cacheKey = new Request(new URL(SUMMARY_PATH, url.origin));
  const hit = await caches.default.match(cacheKey);
  if (hit) return hit;

  const body = await readTelemetrySummaryBody(env);
  if (body === null) {
    console.warn('[telemetry] summary.not_ready');
    return json(
      { error: 'summary_not_ready' },
      { status: 503, headers: { 'Retry-After': String(NOT_READY_RETRY_S) } },
    );
  }
  const res = new Response(body, {
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
      'Cache-Control': `public, max-age=${KEPT_S}`,
    },
  });
  // Best effort: a failed put is logged and the summary still answers (docs/specs/015-api/api.md "Caching").
  await caches.default
    .put(cacheKey, res.clone())
    .catch((err: unknown) => console.error('[telemetry] summary cache put failed', err));
  return res;
}
