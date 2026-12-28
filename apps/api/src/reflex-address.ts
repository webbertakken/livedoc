// The small address of docs.nu for Reflex (docs/specs/017-telemetry/reflex.md "The small address"): the pages tell it
// of a visit, and it passes that on without who sent it. It answers before anything of the api runs: no identity is
// read, no database is asked and no write is counted for it.

import { SmallAddress } from '@webbertakken/reflex/site';
import { clientIp } from './client-ip';
import { notFound } from './responses';
import type { Env } from './types';

export const REFLEX_PATH = '/api/reflex';

/**
 * Answers a page. Nothing is passed on without `REFLEX_URL`, which only docs.nu's deploys set
 * (hosted-vars.json); the address of the visitor is only for counting how much one sends.
 */
export async function answerReflex(request: Request, env: Env): Promise<Response> {
  if (!env.REFLEX_URL) return notFound();
  const answer = SmallAddress.of({
    reflex: env.REFLEX_URL,
    key: env.REFLEX_SITE_KEY ?? null,
    path: REFLEX_PATH,
  });
  return answer(request, clientIp(request));
}
