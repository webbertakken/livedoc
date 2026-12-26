// What comes in on a room's sockets (docs/specs/016-platform/written-rows.md "Frames"). Cloudflare asks for a request
// for every 20 frames, whatever the room makes of them, so whoever sends them pays, a thousand at a time and in advance.
// The count stands in the socket's attachment: a room forgets the rest as it sleeps, and writing it there is free.
import { payerOfSession, readSessionAttachment } from '../room-session';
import type { ClientMessage, Env } from '../types';
import { FRAMES_PER_ROW } from './ceilings';
import { rowLedger } from './ledger-client';
import { Payer } from './payer';

/**
 * Frames paid for at once. More lets a stranger send more before anybody asks, fewer asks his counter more often. Safe
 * range 500 to 5,000.
 */
export const FRAMES_PAID_AHEAD = 1_000;
export const ROWS_PAID_AHEAD = FRAMES_PAID_AHEAD / FRAMES_PER_ROW;

/** Answered with the roster to everybody, or with every op the room remembers: each is the work of a hundred others. */
const ANSWERED_WITH_ALL: ReadonlySet<ClientMessage['kind']> = new Set([
  'hello',
  'identity',
  'sync',
]);
const FRAMES_OF_ALL = 100;

const CLOSING = 2;

type FramesRoom = {
  /** `payer` spends `rows` on the frames he sends next. */
  readonly spend: (payer: Payer, rows: number) => void;
  /** The room ends every connection it has, by starting anew. */
  readonly startAnew: () => void;
};

export class RoomFrames {
  private readonly room: FramesRoom;
  private startsAnew = false;

  constructor(room: FramesRoom) {
    this.room = room;
  }

  /** One more frame, whatever is in it. False from a socket the room closed: it takes nothing more from there. */
  came(ws: WebSocket): boolean {
    if (ws.readyState >= CLOSING || readSessionAttachment(ws)?.ended) {
      this.cameAfterClose(ws);
      return false;
    }
    return this.count(ws, 1);
  }

  /** What a frame counts for beyond itself when the room answers it with all it holds. */
  answeredWithAll(ws: WebSocket, kind: ClientMessage['kind']): void {
    if (ANSWERED_WITH_ALL.has(kind)) this.count(ws, FRAMES_OF_ALL - 1);
  }

  private count(ws: WebSocket, frames: number): boolean {
    const session = readSessionAttachment(ws);
    if (!session) return false;
    const came = (session.frames ?? 0) + frames;
    ws.serializeAttachment({ ...session, frames: came % FRAMES_PAID_AHEAD });
    if (came >= FRAMES_PAID_AHEAD) this.room.spend(payerOfSession(session), ROWS_PAID_AHEAD);
    return true;
  }

  // A closed socket stays open until its other side closes it too, and one that never does may go on sending. Nothing
  // but a new start of the whole room ends such a connection.
  private cameAfterClose(ws: WebSocket): void {
    const session = readSessionAttachment(ws);
    if (!session || this.startsAnew) return;
    const lateFrames = (session.lateFrames ?? 0) + 1;
    ws.serializeAttachment({ ...session, lateFrames });
    if (lateFrames < FRAMES_PAID_AHEAD) return;
    this.startsAnew = true;
    this.room.spend(payerOfSession(session), ROWS_PAID_AHEAD);
    this.room.startAnew();
  }
}

/** A connection pays for its first frames as it opens: null, or when `payer` may open one again (ms). */
export async function payForConnection(
  env: Pick<Env, 'WRITTEN_ROWS_LEDGER'>,
  payer: string | null,
): Promise<number | null> {
  const taken = await rowLedger(env)?.spend(Payer.read(payer) ?? Payer.unnamed, ROWS_PAID_AHEAD);
  return !taken || taken.ok ? null : taken.until;
}
