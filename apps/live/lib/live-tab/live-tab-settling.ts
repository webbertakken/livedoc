// What becomes of the changes made here once the room has refused one of them (docs/specs/006-document/
// kinds-outside-the-canvas.md "A change the room refuses"). The state is read again as the room holds it, and the
// changes are offered to the room on it: all at once, and by halves where that is refused, until the refused ones stand
// alone. Those are dropped, and their words given back; the rest is in the room.
import * as Y from 'yjs';
import type { LiveTabRefusal } from '@livedoc/api-schema';
import { CarriedUpdates, type CarriedValue, type ClockRange } from '@livedoc/live-updates';
import type { RoomAnswer } from '@/lib/api/room';
import type { UnconfirmedStep } from './unconfirmed-steps';

// The most times one settling offers changes to the room before what is still refused goes together: 24 refused among
// 1,024. Each costs a round trip and the room's reading of the state. Safe range: 64 to 1,024.
export const SETTLING_OFFERS_MAX = 512;

/** What the room refused and is no longer here: why, and the words that went with it. */
export type DroppedChanges = {
  readonly refusal: LiveTabRefusal;
  readonly words: readonly string[];
};

/** A binding whose change the room refused, for the next one to take over from. */
export type LiveTabPast = {
  /** The document as its author still sees it, with what the room refused. */
  readonly doc: Y.Doc;
  /** The room has answered everything sent before the change it refused: what it holds of them is in its state. */
  readonly answered: Promise<unknown>;
  /** The changes not taken before; those made while the last were settled come next. */
  take: () => readonly UnconfirmedStep[];
  /** What was dropped before and its author has not put away. */
  readonly dropped: DroppedChanges | null;
  /** Nothing made in the old document counts from here on, and it writes no copy; resolves once its last is written. */
  end: () => Promise<void>;
};

export type Settling = {
  readonly past: LiveTabPast;
  /** The new document, holding what the room holds. */
  readonly live: Y.Doc;
  readonly offer: (update: Uint8Array) => Promise<RoomAnswer>;
  /** The room holds these changes now. */
  readonly taken: (update: Uint8Array) => void;
  /** The room did not answer: these changes wait in the new document, as any made while it is closed. */
  readonly held: (update: Uint8Array) => void;
  readonly carriedValue?: CarriedValue;
  readonly lostWords?: (doc: Y.Doc, lost: readonly ClockRange[]) => string[];
};

const newClient = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** Settles every change of the past and answers what was dropped, or null when nothing was. */
export async function settlePast(settling: Settling): Promise<DroppedChanges | null> {
  const { past, live, offer } = settling;
  const carried = new CarriedUpdates(settling.carriedValue);
  const clientHere = newClient();
  let refusal: LiveTabRefusal | null = null;
  let offers = 0;
  let isSilent = false;

  const drop = (steps: readonly UnconfirmedStep[], why: LiveTabRefusal) => {
    refusal = why;
    carried.drop(steps.map(({ update }) => update));
  };
  // The room says nothing: each change waits by itself, so a refusal of one later still finds it alone.
  const holdEach = (steps: readonly UnconfirmedStep[], client: number) => {
    for (const { update } of steps) {
      const made = carried.carry([update], live, client);
      if (made.update) settling.held(made.update);
      carried.keep(made);
    }
  };
  const settle = async (steps: readonly UnconfirmedStep[], client: number): Promise<void> => {
    if (steps.length === 0) return;
    if (isSilent) return holdEach(steps, client);
    const made = carried.carry(
      steps.map(({ update }) => update),
      live,
      client,
    );
    if (!made.update) return carried.keep(made);
    const answer = await offer(made.update);
    offers += 1;
    if (answer === 'taken') {
      settling.taken(made.update);
      return carried.keep(made);
    }
    if (answer === 'unanswered') {
      isSilent = true;
      return holdEach(steps, client);
    }
    if (steps.length === 1 || offers >= SETTLING_OFFERS_MAX) return drop(steps, answer.refused);
    // By halves, in the order they were made: the later stand on the earlier.
    const middle = steps.length >> 1;
    await settle(steps.slice(0, middle), client);
    await settle(steps.slice(middle), client);
  };

  await past.answered;
  for (let steps = past.take(); steps.length > 0; steps = past.take()) {
    const copies = new Set(steps.map(({ copyClient }) => copyClient));
    for (const client of copies) {
      const own = steps.filter(({ copyClient }) => copyClient === client);
      // Another browser tab found the same copy and carried it: its changes are in the document already.
      if (client !== null && Y.getState(live.store, client) > 0) continue;
      for (const step of own) if (step.refused) drop([step], step.refused);
      await settle(
        own.filter(({ refused }) => !refused),
        client ?? clientHere,
      );
    }
  }
  if (refusal === null) return past.dropped;
  const words = settling.lostWords?.(past.doc, carried.lost) ?? [];
  return { refusal, words: [...(past.dropped?.words ?? []), ...words] };
}
