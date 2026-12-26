// What a live tab kind's door says of an update it did not take (docs/specs/006-document/kinds-outside-the-canvas.md
// "Live state"): the room's refusal, which no retry changes, told from a failure that one may.
import { LIVE_TAB_REFUSAL_NAMES, type LiveTabRefusal } from '@livedoc/api-schema';
import { ApiError } from '@/lib/api-client';

const TOO_LARGE = 413;

/** Why the room refused an update sent by the door, or null when it is not known to have. */
export function refusalByTheDoor(error: unknown): LiveTabRefusal | null {
  if (!(error instanceof ApiError)) return null;
  const name = LIVE_TAB_REFUSAL_NAMES.find((known) => known === error.code);
  if (name) return name;
  // Past any size the door takes, whichever it names, it is the state's: no smaller than it was next time.
  return error.status === TOO_LARGE ? 'state' : null;
}
