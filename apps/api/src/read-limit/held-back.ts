// A network that the read limit holds for long (docs/specs/016-platform/read-limit.md "Webber hears of it"). Each
// isolate watches what it refuses itself, so a flood of refusals costs no call to anything.
import type { Env } from '../types';
import { tellOperatorOnceADay } from '../worker-issues/operator-notice-once';

/** Refused this long with no pause of `PAUSE_MS`, a network is held for long. */
export const HELD_LONG_MS = 10 * 60_000;
export const PAUSE_MS = 2 * 60_000;

const WATCHED_MAX = 1_000;
const watched = new Map<string, { since: number; last: number }>();

/** Notes a refusal; the work of telling the operator once the network is held for long, else null. */
export function heldBackTooLong(env: Env, network: string, now: number): Promise<void> | null {
  const seen = watched.get(network);
  const since = seen && now - seen.last < PAUSE_MS ? seen.since : now;
  if (!seen && watched.size >= WATCHED_MAX) watched.clear();
  watched.set(network, { since, last: now });
  if (now - since < HELD_LONG_MS) return null;
  // Counted anew, so the next word about it is another ten minutes away at least.
  watched.set(network, { since: now, last: now });
  return tellOperatorOnceADay(
    env,
    'reads-held-back',
    {
      subject: 'LiveDoc keeps refusing one address',
      what: `The network ${network} has asked for more than it may read for at least ten minutes.`,
      points: [
        'Its reads are refused for the rest of each minute, and nobody else notices.',
        'Block the network in the Cloudflare dashboard, under Security, if it does not stop.',
        'This is told once a day at most.',
      ],
    },
    now,
  );
}

/** For tests: an isolate that has seen nothing. */
export function forgetHeldBack(): void {
  watched.clear();
}
