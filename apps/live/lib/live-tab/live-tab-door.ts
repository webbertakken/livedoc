// What a live tab kind's door says of an update it did not take (docs/specs/006-document/kinds-outside-the-canvas.md
// "Live state"): the room's refusal, which no retry changes, told from a failure that one may.
import { LIVE_TAB_ID_TAKEN, LIVE_TAB_REFUSAL_NAMES } from '@livedoc/api-schema';
import { ApiError } from '@/lib/api-client';
import type { RoomAnswer } from '@/lib/api/room';

const TOO_LARGE = 413;

/** What the room says of an update the door did not take: refused and why, or nothing where it is not known to have. */
export function answerByTheDoor(error: unknown): RoomAnswer {
  if (!(error instanceof ApiError)) return 'unanswered';
  // The door names no id: any this page wrote under may be the one.
  if (error.code === LIVE_TAB_ID_TAKEN) return { idTaken: null };
  const name = LIVE_TAB_REFUSAL_NAMES.find((known) => known === error.code);
  if (name) return { refused: name };
  // Past any size the door takes, whichever it names, it is the state's: no smaller than it was next time.
  return error.status === TOO_LARGE ? { refused: 'state' } : 'unanswered';
}
