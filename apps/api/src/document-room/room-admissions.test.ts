import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionAttachment } from '../room-session';
import type { ClientMessage } from '../types';
import { HELD_MAX_CHARS, RENEWAL_ANSWER_MS, RoomAdmissions } from './room-admissions';

// docs/specs/015-api/api.md "An admission has an end": what waits, for how long, and what a dead socket does to it.
// The rules through the routes and a whole room are in room-access-ends.test.ts.

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const FRAME = { kind: 'sync', epoch: null, lastSeq: 0 } as ClientMessage;

function room() {
  const taken: ClientMessage[] = [];
  const lapsed: WebSocket[] = [];
  const admissions = new RoomAdmissions({
    readSession: (ws) => (ws.deserializeAttachment() as SessionAttachment | null) ?? null,
    take: (_ws, msg) => void taken.push(msg),
    lapse: (ws) => void lapsed.push(ws),
    after: (ms, work) => {
      const timer = setTimeout(work, ms);
      return () => clearTimeout(timer);
    },
  });
  const seat = (session: Partial<SessionAttachment> | null, dead = false) => {
    let attachment: unknown = session;
    const sent: string[] = [];
    const ws = {
      send: (frame: string) => {
        if (dead) throw new Error('closed');
        sent.push(frame);
      },
      serializeAttachment: (value: unknown) => {
        if (dead) throw new Error('closed');
        attachment = value;
      },
      deserializeAttachment: () => attachment,
    } as unknown as WebSocket;
    return { ws, sent, session: () => attachment as SessionAttachment };
  };
  const askOf = (sent: string[]) => (JSON.parse(sent.at(-1)!) as { ask: string }).ask;
  return { admissions, seat, taken, lapsed, askOf };
}

describe('RoomAdmissions', () => {
  it('lets frames pass while the admission holds', () => {
    const { admissions, seat } = room();
    const { ws, sent } = seat({ until: Date.now() + 1 });
    expect(admissions.sendsNow(ws, 'a')).toBe(true);
    expect(admissions.takesNow(ws, FRAME, 1)).toBe(true);
    expect(sent).toEqual([]);
  });

  it('holds both directions behind one ask, and lets them go in order', () => {
    const { admissions, seat, taken, askOf } = room();
    const { ws, sent, session } = seat({ until: 0 });
    expect(admissions.sendsNow(ws, 'a')).toBe(false);
    expect(admissions.sendsNow(ws, 'b')).toBe(false);
    expect(admissions.takesNow(ws, FRAME, 1)).toBe(false);
    expect(sent).toHaveLength(1);

    const ask = askOf(sent);
    expect(admissions.askedWith('another')).toBeNull();
    expect(admissions.askedWith(ask)).toBe(ws);
    admissions.renew(ws, session(), Date.now() + 60_000);

    expect(sent.slice(1)).toEqual(['a', 'b']);
    expect(taken).toEqual([FRAME]);
    expect(admissions.askedWith(ask)).toBeNull();
  });

  it('asks again, sending nothing, when the renewed admission is over already', () => {
    const { admissions, seat, askOf } = room();
    const { ws, sent, session } = seat({ until: 0 });
    admissions.sendsNow(ws, 'a');
    const first = askOf(sent);
    admissions.renew(ws, session(), Date.now());
    expect(sent).toHaveLength(2);
    expect(askOf(sent)).not.toBe(first);
  });

  it('lets a page go that does not answer in time', () => {
    const { admissions, seat, lapsed } = room();
    const { ws } = seat({ until: 0 });
    admissions.sendsNow(ws, 'a');
    vi.advanceTimersByTime(RENEWAL_ANSWER_MS - 1);
    expect(lapsed).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(lapsed).toEqual([ws]);
  });

  it('lets a page go once, after the frame at hand, when too much waits for it', () => {
    const { admissions, seat, lapsed } = room();
    const { ws } = seat({ until: 0 });
    for (let i = 0; i < 4; i++) admissions.sendsNow(ws, 'x'.repeat(HELD_MAX_CHARS + 1));
    expect(lapsed).toEqual([]);
    vi.advanceTimersByTime(RENEWAL_ANSWER_MS);
    expect(lapsed).toEqual([ws]);
  });

  it('drops everything of a session that has ended, after a wake too', () => {
    const { admissions, seat, taken, lapsed } = room();
    const { ws, sent } = seat({ until: 0 });
    admissions.takesNow(ws, FRAME, 1);
    admissions.end(ws);
    expect(admissions.hasEnded(ws)).toBe(true);
    expect(room().admissions.hasEnded(ws)).toBe(true);
    expect(admissions.sendsNow(ws, 'a')).toBe(false);
    vi.advanceTimersByTime(RENEWAL_ANSWER_MS);
    expect([sent.length, taken.length, lapsed.length]).toEqual([1, 0, 0]);
  });

  it('ends a socket that died, or never held a session, without a word', () => {
    const { admissions, seat } = room();
    for (const { ws } of [seat({ until: 0 }, true), seat(null)]) {
      expect(admissions.sendsNow(ws, 'a')).toBe(false);
      admissions.end(ws);
      expect(admissions.hasEnded(ws)).toBe(true);
    }
  });

  it('forgets what waited for a socket that closed', () => {
    const { admissions, seat, lapsed } = room();
    const { ws } = seat({ until: 0 });
    admissions.sendsNow(ws, 'a');
    admissions.forget(ws);
    vi.advanceTimersByTime(RENEWAL_ANSWER_MS);
    expect(lapsed).toEqual([]);
  });

  it('renews a session nothing waited for', () => {
    const { admissions, seat } = room();
    const { ws, session } = seat({ until: 0 });
    admissions.renew(ws, session(), Date.now() + 1);
    expect(admissions.sendsNow(ws, 'a')).toBe(true);
  });
});
