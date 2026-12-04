// The api's probe answers (docs/specs/016-platform/worker-issues.md "Probe answers"): every `2xx` it gives a probe
// path is logged and counted in the worker issues ledger, after the answer has gone; the mcp counts its own through
// the `ProbeAnswers` entrypoint, the api's, over its service binding.
import { recordProbeAnswer } from '@livedoc/api-schema';
import { WorkerEntrypoint } from 'cloudflare:workers';
import type { Env } from '../types';
import { workerIssuesLedger } from './ledger-client';

// One probe answer counted on today's UTC day; throws when the ledger is unbound or fails.
async function countProbeAnswer(env: Env): Promise<void> {
  const ledger = workerIssuesLedger(env);
  if (!ledger) throw new Error('worker issues ledger unbound');
  await ledger.countProbeAnswer(Date.now());
}

// The api's answer to a request, recorded when it is a probe answer; handed to `waitUntil`, it never throws.
export function noteProbeAnswer(
  env: Env,
  request: Request,
  response: Response,
  waitUntil: ((promise: Promise<unknown>) => void) | undefined,
): void {
  if (response.status < 200 || response.status >= 300) return;
  const recording = recordProbeAnswer({
    worker: 'api',
    method: request.method,
    url: request.url,
    status: response.status,
    count: () => countProbeAnswer(env),
  });
  waitUntil?.(recording);
}

// The mcp's way in (its `PROBE_ANSWERS` binding): reachable over a service binding only, never from the internet.
export class ProbeAnswers extends WorkerEntrypoint<Env> {
  async count(): Promise<void> {
    await countProbeAnswer(this.env);
  }
}
