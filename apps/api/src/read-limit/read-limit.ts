// The limit on reads (docs/specs/016-platform/read-limit.md): what one network may read in a minute, counted in units
// before the database is asked anything. A read takes one, and more for the time the database worked for it, so a slow
// read that nobody has written yet is held as well.
import { apiRouteLabel } from '@livedoc/api-schema';
import { clientIp, clientNetwork } from '../client-ip';
import { rateLimited } from '../responses';
import type { Env } from '../types';
import type { DatabaseUse } from './database-use';
import { heldBackTooLong } from './held-back';
import { readKindOf } from './read-kind';
import { LastUnits, takeUnits, type UnitLimiter as Limiter } from './units';

/** Each such stretch of the database's time is one more unit. */
export const UNIT_MS = 4;
/** The most units one read takes for its time: each is a call to the limiter. */
export const TIME_UNITS_MAX = 50;

type Background = (work: Promise<unknown>) => void;

// What a route last took for a network's time, taken before its next read.
const lastUnits = new LastUnits();

/** For tests: an isolate that has seen nothing. */
export function forgetReadCosts(): void {
  lastUnits.forget();
}

const take = (limiter: Limiter, key: string, units: number) =>
  takeUnits(limiter, key, units, '[read-limit]');

/**
 * Answers `request` with `answer`, or with 429 where its network has read too much this minute; `use` is what the
 * answer notes of the database. A change, and any request of a host without the limiters, is answered as it is.
 */
export async function withReadLimit(
  request: Request,
  env: Env,
  use: DatabaseUse,
  background: Background | undefined,
  answer: () => Promise<Response>,
): Promise<Response> {
  const kind = readKindOf(request);
  const limiter = kind === 'picture' ? env.PICTURE_READ_RATE_LIMITER : env.READ_RATE_LIMITER;
  const ip = clientIp(request, '');
  // Our own workers ask for others and name no address: each token they bring has a limit of its own
  // (API_TOKEN_READ_RATE_LIMITER).
  if (!kind || !limiter || (kind === 'token' && !ip)) return answer();

  const network = clientNetwork(ip || 'anonymous');
  const key = `${kind}:${network}`;
  const label = apiRouteLabel(request.method, request.url);
  const route = `${key} ${label}`;
  const expected = lastUnits.of(route);
  if (!(await take(limiter, key, 1 + expected))) {
    console.warn('[read-limit] refused', { kind, route: label });
    const told = heldBackTooLong(env, network, Date.now());
    if (told) background?.(told);
    return rateLimited();
  }
  try {
    return await answer();
  } finally {
    const units = Math.min(TIME_UNITS_MAX, Math.floor(use.ms / UNIT_MS));
    lastUnits.note(route, units);
    if (units > expected) {
      const more = take(limiter, key, units - expected);
      if (background) background(more);
      else await more;
    }
  }
}
