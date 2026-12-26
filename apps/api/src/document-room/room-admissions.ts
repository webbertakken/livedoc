import type { ClientMessage } from '../types';
import type { SessionAttachment } from '../room-session';
import type { RoomTimer } from '../written-rows/room-rows';

// Each session's admission as the room keeps it (docs/specs/015-api/api.md "An admission has an end"). Nothing runs
// on a clock: an admission that is over is noticed when the room is about to send its session a frame or to take one
// from it. That frame waits, the page is asked to show its access again, and what waited goes on in its order once it
// has. A session nothing happens to costs nothing.

// How long a page has to answer before its session ends. The room is awake as it asks, and a hibernating room waits
// this long for quiet anyway, so the timer holds no room that would sleep. Safe range: 5 s to 30 s.
export const RENEWAL_ANSWER_MS = 10_000;
// The most text that waits for one session. A session past it ends; its page joins again and catches up.
export const HELD_MAX_CHARS = 512 * 1024;

type Standing = { until: number; ended: boolean };

type Waiting = {
  ask: string;
  callOff: () => void;
  toPage: string[];
  fromPage: ClientMessage[];
  chars: number;
  // Past HELD_MAX_CHARS: the session ends once the frame at hand has gone round.
  full: boolean;
};

type AdmissionsRoom = {
  readSession: (ws: WebSocket) => SessionAttachment | null;
  // Runs a frame that waited, as if it arrived now.
  take: (ws: WebSocket, msg: ClientMessage) => void;
  // The page did not show its access again.
  lapse: (ws: WebSocket) => void;
  // The room's timer, whose time is paid for.
  after: RoomTimer;
};

export class RoomAdmissions {
  // Read from the attachment once per socket and wake: every frame asks it of every recipient.
  private readonly standings = new WeakMap<WebSocket, Standing>();
  private readonly waiting = new Map<WebSocket, Waiting>();

  private readonly room: AdmissionsRoom;

  constructor(room: AdmissionsRoom) {
    this.room = room;
  }

  /** Whether the room has ended this session. Its socket may live on until the other side closes it too. */
  hasEnded(ws: WebSocket): boolean {
    return this.standingOf(ws).ended;
  }

  /** Whether a frame to this session goes out now; when not, it waits or is dropped. */
  sendsNow(ws: WebSocket, frame: string): boolean {
    const verdict = this.judge(ws);
    if (verdict === 'wait') this.hold(ws, frame.length, (held) => held.toPage.push(frame));
    return verdict === 'go';
  }

  /** Whether a frame from this session is taken now; when not, it waits or is dropped. */
  takesNow(ws: WebSocket, msg: ClientMessage, chars: number): boolean {
    const verdict = this.judge(ws);
    if (verdict === 'wait') this.hold(ws, chars, (held) => held.fromPage.push(msg));
    return verdict === 'go';
  }

  /** The session an ask was put to, while its answer is still awaited. */
  askedWith(ask: string): WebSocket | null {
    for (const [ws, held] of this.waiting) if (held.ask === ask) return ws;
    return null;
  }

  /** The page showed its access again: what waited goes on, in its order. */
  renew(ws: WebSocket, session: SessionAttachment, until: number): void {
    ws.serializeAttachment({ ...session, until } satisfies SessionAttachment);
    this.standings.set(ws, { until, ended: false });
    const held = this.release(ws);
    if (!held) return;
    for (const frame of held.toPage) if (this.sendsNow(ws, frame)) sendQuietly(ws, frame);
    for (const msg of held.fromPage) this.room.take(ws, msg);
  }

  /** The room ends this session: what waited is dropped, and nothing more is sent to it or taken from it. */
  end(ws: WebSocket): void {
    this.release(ws);
    this.standings.set(ws, { until: 0, ended: true });
    const session = this.room.readSession(ws);
    if (!session) return;
    try {
      ws.serializeAttachment({ ...session, ended: true } satisfies SessionAttachment);
    } catch {
      // The socket is gone, and its session with it.
    }
  }

  /** The socket closed. */
  forget(ws: WebSocket): void {
    this.release(ws);
  }

  private standingOf(ws: WebSocket): Standing {
    const known = this.standings.get(ws);
    if (known) return known;
    const session = this.room.readSession(ws);
    const standing = { until: session?.until ?? 0, ended: session?.ended === true };
    this.standings.set(ws, standing);
    return standing;
  }

  private judge(ws: WebSocket): 'go' | 'wait' | 'drop' {
    const { until, ended } = this.standingOf(ws);
    if (ended) return 'drop';
    return until > Date.now() ? 'go' : 'wait';
  }

  private hold(ws: WebSocket, chars: number, keep: (held: Waiting) => void): void {
    const held = this.waiting.get(ws) ?? this.ask(ws);
    if (held.full) return;
    if (held.chars > HELD_MAX_CHARS) {
      held.full = true;
      held.callOff();
      held.callOff = this.room.after(0, () => this.room.lapse(ws));
      return;
    }
    held.chars += chars;
    keep(held);
  }

  private ask(ws: WebSocket): Waiting {
    const held: Waiting = {
      ask: crypto.randomUUID(),
      callOff: this.room.after(RENEWAL_ANSWER_MS, () => this.room.lapse(ws)),
      toPage: [],
      fromPage: [],
      chars: 0,
      full: false,
    };
    this.waiting.set(ws, held);
    sendQuietly(ws, JSON.stringify({ kind: 'renew', ask: held.ask }));
    return held;
  }

  private release(ws: WebSocket): Waiting | null {
    const held = this.waiting.get(ws);
    if (!held) return null;
    held.callOff();
    this.waiting.delete(ws);
    return held;
  }
}

// A send that throws met a socket that died without the runtime noticing yet; the runtime reaps it.
function sendQuietly(ws: WebSocket, frame: string): void {
  try {
    ws.send(frame);
  } catch {
    // Reaped by the runtime.
  }
}
