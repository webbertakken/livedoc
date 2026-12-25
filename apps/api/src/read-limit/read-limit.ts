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

/** Each such stretch of the database's time is one more unit. */
export const UNIT_MS = 4;
/** The most units one read takes for its time: each is a call to the limiter. */
export const TIME_UNITS_MAX = 50;

type Limiter = NonNullable<Env['READ_RATE_LIMITER']>;
type Background = (work: Promise<unknown>) => void;

// What a route last took for a network's time, by this isolate: taken before the next one, so reads sent all at once
// are held by what they cost and not only those after the first has answered. Forgotten whole when it is full.
const REMEMBERED_MAX = 5_000;
const lastUnits = new Map<string, number>();

function remember(route: string, units: number): void {
  if (lastUnits.size >= REMEMBERED_MAX) lastUnits.clear();
  if (units > 0) lastUnits.set(route, units);
  else lastUnits.delete(route);
}

/** For tests: an isolate that has seen nothing. */
export function forgetReadCosts(): void {
  lastUnits.clear();
}

// A limiter that fails stops nobody: it guards the api, and must not be what takes it down.
async function take(limiter: Limiter, key: string, units: number): Promise<boolean> {
  try {
    const taken = await Promise.all(Array.from({ length: units }, () => limiter.limit({ key })));
    return taken.every(({ success }) => success);
  } catch (err) {
    console.error('[read-limit] count_failed', err);
    return true;
  }
}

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
  const expected = lastUnits.get(route) ?? 0;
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
    remember(route, units);
    if (units > expected) {
      const more = take(limiter, key, units - expected);
      if (background) background(more);
      else await more;
    }
  }
}
