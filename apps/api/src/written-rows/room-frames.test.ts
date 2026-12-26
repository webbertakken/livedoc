import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../types';
import { bindTestRowLedgers } from '../test-rows-ledger';
import { FRAMES_PER_ROW, PAYER_GRACE_ROWS, PAYER_ROWS_PER_DAY } from './ceilings';
import { FRAMES_PAID_AHEAD, payForConnection, RoomFrames, ROWS_PAID_AHEAD } from './room-frames';

// docs/specs/016-platform/written-rows.md "Frames".

const GUEST = 'guest:g1';
const OPEN = 1;
const CLOSING = 2;

type Socket = WebSocket & { readyState: number };

function socket(payer: string | null = GUEST, more: object = {}): Socket {
  let attachment: unknown = { presenceId: 'p', presence: null, following: 'q', payer, ...more };
  return {
    readyState: OPEN,
    serializeAttachment: (value: unknown) => void (attachment = structuredClone(value)),
    deserializeAttachment: () => attachment,
  } as unknown as Socket;
}

function room() {
  const hooks = { spend: vi.fn(), startAnew: vi.fn() };
  return { ...hooks, frames: new RoomFrames(hooks), wake: () => new RoomFrames(hooks) };
}

const come = (frames: RoomFrames, ws: Socket, times: number) => {
  let taken = 0;
  for (let i = 0; i < times; i++) if (frames.came(ws)) taken++;
  return taken;
};

describe('frames', () => {
  it('are paid for by the thousand, the first of them with the connection', () => {
    const { frames, spend } = room();
    const ws = socket();

    expect(come(frames, ws, FRAMES_PAID_AHEAD - 1)).toBe(FRAMES_PAID_AHEAD - 1);
    expect(spend).not.toHaveBeenCalled();
    come(frames, ws, 1);
    expect(spend).toHaveBeenCalledExactlyOnceWith({ group: 'guest', key: 'g1' }, ROWS_PAID_AHEAD);
    come(frames, ws, FRAMES_PAID_AHEAD);
    expect(spend).toHaveBeenCalledTimes(2);
    expect(ROWS_PAID_AHEAD * FRAMES_PER_ROW).toBe(FRAMES_PAID_AHEAD);
  });

  it('stay counted while the room sleeps, beside all else its session holds', () => {
    const { frames, wake, spend } = room();
    const ws = socket();
    come(frames, ws, FRAMES_PAID_AHEAD - 1);

    come(wake(), ws, 1);

    expect(spend).toHaveBeenCalledOnce();
    expect(ws.deserializeAttachment()).toMatchObject({ presenceId: 'p', following: 'q' });
  });

  it('count for a hundred where the room answers with all it holds', () => {
    for (const kind of ['hello', 'identity', 'sync'] as const) {
      const { frames, spend } = room();
      const ws = socket();
      for (let i = 0; i < FRAMES_PAID_AHEAD / 100; i++) {
        expect(spend).not.toHaveBeenCalled();
        frames.came(ws);
        frames.answeredWithAll(ws, kind);
      }
      expect(spend).toHaveBeenCalledOnce();
    }
  });

  it('count for one where it does not', () => {
    const { frames, spend } = room();
    const ws = socket();
    for (let i = 0; i < FRAMES_PAID_AHEAD - 1; i++) {
      frames.came(ws);
      frames.answeredWithAll(ws, 'op');
    }
    expect(spend).not.toHaveBeenCalled();
  });

  it('are not taken from a socket the room closed', () => {
    const { frames, startAnew } = room();
    const [mine, theirs] = [socket(), socket('account:a')];
    mine.readyState = CLOSING;

    expect(come(frames, mine, 50)).toBe(0);
    expect(come(frames, theirs, 50)).toBe(50);
    expect(startAnew).not.toHaveBeenCalled();
  });

  it('are not taken from a session the room ended, whatever its socket says', () => {
    const { frames, startAnew } = room();
    const ws = socket(GUEST, { ended: true });

    expect(come(frames, ws, FRAMES_PAID_AHEAD - 1)).toBe(0);
    expect(startAnew).not.toHaveBeenCalled();
    come(frames, ws, 1);
    expect(startAnew).toHaveBeenCalledOnce();
  });

  it('have the room start anew, once, where a closed socket goes on sending', () => {
    const { frames, spend, startAnew, wake } = room();
    const ws = socket();
    come(frames, ws, FRAMES_PAID_AHEAD - 1);
    ws.readyState = CLOSING;

    come(frames, ws, FRAMES_PAID_AHEAD / 2);
    const woken = wake();
    come(woken, ws, FRAMES_PAID_AHEAD / 2 - 1);
    expect(startAnew).not.toHaveBeenCalled();
    come(woken, ws, 1);
    expect(startAnew).toHaveBeenCalledOnce();
    expect(spend).toHaveBeenCalledExactlyOnceWith({ group: 'guest', key: 'g1' }, ROWS_PAID_AHEAD);
    come(woken, ws, 2 * FRAMES_PAID_AHEAD);
    expect(startAnew).toHaveBeenCalledOnce();
  });

  it('of a socket that is no session are not taken', () => {
    const { frames } = room();
    const ws = { readyState: OPEN, deserializeAttachment: () => null } as unknown as Socket;
    expect(frames.came(ws)).toBe(false);
  });
});

describe('a connection', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('pays for its first frames as it opens', async () => {
    const env = {} as Env;
    const rows = bindTestRowLedgers(env);
    expect(await payForConnection(env, 'account:a')).toBeNull();
    expect(rows.used('account:a')).toBe(ROWS_PAID_AHEAD);
  });

  it('opens past the ceiling and not past the grace', async () => {
    const env = {} as Env;
    const rows = bindTestRowLedgers(env);
    rows.of(GUEST).settle(GUEST, 0, PAYER_ROWS_PER_DAY.guest);
    expect(await payForConnection(env, GUEST)).toBeNull();
    rows.of(GUEST).settle(GUEST, 0, PAYER_GRACE_ROWS);
    expect(await payForConnection(env, GUEST)).toBeGreaterThan(Date.now());
  });

  it('opens on a host that counts nothing', async () => {
    expect(await payForConnection({}, GUEST)).toBeNull();
  });

  it('that names no payer is charged to the shared guest', async () => {
    const env = {} as Env;
    const rows = bindTestRowLedgers(env);
    await payForConnection(env, null);
    expect(rows.payers()).toEqual(['guest:unnamed']);
  });
});
