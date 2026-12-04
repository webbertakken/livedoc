// The mcp's probe answers (docs/specs/016-platform/worker-issues.md "Probe answers"): every `2xx` it gives a probe
// path is logged and counted, after the answer has gone, through the api's `ProbeAnswers` entrypoint.
import { recordProbeAnswer } from '@livedoc/api-schema';
import type { MiddlewareHandler } from 'hono';
import type { Env } from './env';

// Counts the answer through the `PROBE_ANSWERS` binding; throws when it is unbound or the call fails.
async function countProbeAnswer(env: Env): Promise<void> {
  if (!env.PROBE_ANSWERS) throw new Error('PROBE_ANSWERS unbound');
  await env.PROBE_ANSWERS.count();
}

// Runs after every route: the answer goes out unchanged, and a probe answer is recorded in the background.
export const probeAnswers: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  await next();
  const recording = recordProbeAnswer({
    worker: 'mcp',
    method: c.req.method,
    url: c.req.url,
    status: c.res.status,
    count: () => countProbeAnswer(c.env),
  });
  // Hono's `executionCtx` throws when the runtime supplied none (a unit test), so the recording is awaited instead.
  try {
    c.executionCtx.waitUntil(recording);
  } catch {
    await recording;
  }
};
