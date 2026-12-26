import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRESENCE_OP_KINDS, ROOM_OP_KINDS, type AccessLevel } from '@livedoc/api-schema';
import { base64OfBytes } from '@livedoc/text-documents';
import { NO_ONE_IDENTITY } from '../document-room/document-route';
import { roomNetwork, tabSeed } from '../test-room-network';
import { MS_AWAKE_PER_ROW, PAYER_GRACE_ROWS, PAYER_ROWS_PER_DAY } from './ceilings';
import { rowLedger } from './ledger-client';
import { Payer } from './payer';
import { RequestRows } from './request-rows';
import { FRAMES_PAID_AHEAD, ROWS_PAID_AHEAD } from './room-frames';
import { underTally } from './tally';
import { typing } from './test-visitors';

// docs/specs/016-platform/written-rows.md "Time awake", in a real room on SQLite with the real counters.

const NOW = Date.UTC(2026, 11, 24, 12);
const GUEST = 'guest:g1';
const HOST = 'account:host';
/** An update of a text document with no change in it. */
const NOTHING = Uint8Array.of(0, 0);
const POLL = { id: 'p', question: 'Ok?', style: 'text', options: [], startedAt: 1, hostKey: 'h' };

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  for (const level of ['info', 'warn', 'log', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// What an op of any kind may be about: a kind reads its own and leaves the rest.
const ABOUT = {
  tabId: 't',
  elementIds: ['e'],
  pollId: POLL.id,
  value: 'No',
  update: base64OfBytes(typing('a')[0]!),
};

type Frame = {
  kind: string;
  until?: number;
  token?: string;
  op?: { kind: string; update?: string };
};

async function room() {
  const net = roomNetwork(['d']);
  const { documentRoom } = await import('../document-room/document-client');
  await documentRoom(net.env, 'd').create(tabSeed([{ id: 't', extra: { kind: 'text-document' } }]));
  const handle = net.room('d');
  let awake = handle.room;
  const seat = (level: AccessLevel, payer = GUEST) => {
    let attachment: unknown = null;
    const heard: Frame[] = [];
    const closed: number[] = [];
    const ws = {
      // As the runtime has it: open, then closing until the other side closes too.
      get readyState() {
        return closed.length === 0 ? 1 : 2;
      },
      send: (frame: string) => void heard.push(JSON.parse(frame) as Frame),
      close: (code: number) => void closed.push(code),
      serializeAttachment: (value: unknown) => void (attachment = structuredClone(value)),
      // Let in for good: these tests move the clock by hours, and are not about admissions.
      deserializeAttachment: () => attachment && { ...attachment, until: Infinity },
    } as unknown as WebSocket;
    const none = null;
    awake.acceptSession(
      ws,
      level,
      false,
      none,
      none,
      false,
      none,
      none,
      none,
      'k',
      'd',
      false,
      payer,
    );
    const send = (text: string | ArrayBuffer) => awake.webSocketMessage(ws, text);
    const say = (frame: unknown) => send(JSON.stringify(frame));
    const hello = (facilitatorToken?: string) =>
      say({
        kind: 'hello',
        participant: { id: 'me', name: 'Me', color: '#123456' },
        ...(facilitatorToken === undefined ? {} : { facilitatorToken }),
      });
    hello();
    const change = (update: Uint8Array) =>
      say({
        kind: 'op',
        op: { kind: 'text-document', tabId: 't', update: base64OfBytes(update) },
      });
    return {
      heard,
      closed,
      send,
      say,
      hello,
      change,
      leaves: () => awake.webSocketClose(ws),
      paused: () => heard.filter((f) => f.kind === 'writes-paused'),
    };
  };
  const written = () =>
    Number(handle.sql.prepare('SELECT total_changes() AS n').get()!.n) + handle.storageWrites();
  const stored = () =>
    Number(handle.sql.prepare('SELECT COUNT(*) AS n FROM text_document_updates').get()!.n);
  // Asleep, it forgets everything but its storage and its sockets.
  const sleeps = async () => {
    await vi.advanceTimersByTimeAsync(60_000);
    awake = handle.wake();
    await vi.advanceTimersByTimeAsync(0);
  };
  return { net, handle, seat, stored, written, sleeps };
}

const quiet = () => vi.advanceTimersByTimeAsync(60_000);
const full = (net: Awaited<ReturnType<typeof room>>['net']) =>
  net.rows.of(GUEST).settle(GUEST, 0, PAYER_ROWS_PER_DAY.guest);

describe('a paused payer', () => {
  it('stays paused in a room that slept', async () => {
    const { net, seat, stored, sleeps } = await room();
    full(net);
    const me = seat('edit');
    await quiet();
    const before = stored();

    for (const update of typing('a', 'ab', 'abc', 'abcd', 'abcde')) {
      await sleeps();
      me.change(update);
      await quiet();
    }

    expect(stored()).toBe(before);
    expect(me.paused()).toHaveLength(5);
  });

  it('writes no row by any frame, before the room slept or after', async () => {
    const { net, seat, written, sleeps } = await room();
    const host = seat('edit', HOST);
    host.say({ kind: 'facilitator', action: 'claim' });
    host.say({ kind: 'op', op: { kind: 'poll-start', poll: POLL } });
    await quiet();
    full(net);

    for (const kind of ROOM_OP_KINDS) {
      const me = seat('edit');
      await sleeps();
      const before = written();
      for (let again = 0; again < 3; again++) me.say({ kind: 'op', op: { kind, ...ABOUT } });
      await vi.advanceTimersByTimeAsync(1_000);
      me.say({ kind: 'op', op: { kind, ...ABOUT } });
      await quiet();
      expect({ kind, rows: written() - before }).toEqual({ kind, rows: 0 });
    }
  });

  it('does not move the baton by saying hello', async () => {
    const { net, seat, written, sleeps } = await room();
    const me = seat('edit');
    me.say({ kind: 'facilitator', action: 'claim' });
    await quiet();
    const token = me.heard.find((f) => f.token !== undefined)!.token;
    full(net);
    const again = seat('edit');
    await sleeps();
    const before = written();

    for (let i = 0; i < 5; i++) {
      again.hello(token);
      me.hello(token);
    }
    await quiet();

    expect(written()).toBe(before);
  });

  it('goes on when the pause is over, and his other pages hear it', async () => {
    const { net, seat, stored, sleeps } = await room();
    full(net);
    const [me, other] = [seat('edit'), seat('edit')];
    const [first, second] = typing('a', 'ab');
    me.change(first!);
    await quiet();
    const before = stored();
    vi.setSystemTime(NOW + 13 * 3_600_000);
    await sleeps();

    me.change(first!);
    me.change(second!);
    await quiet();

    expect(stored()).toBeGreaterThan(before);
    expect(other.paused().at(-1)?.until).toBe(0);
  });
});

describe('a payer who may write', () => {
  it.each(['select', 'poll-answer', 'text-document'])('has his %s stored', async (kind) => {
    const { seat, written } = await room();
    seat('edit', HOST).say({ kind: 'op', op: { kind: 'poll-start', poll: POLL } });
    const me = seat('edit');
    await quiet();
    const before = written();

    me.say({ kind: 'op', op: { kind, ...ABOUT } });
    await quiet();

    expect(written()).toBeGreaterThan(before);
  });

  it('has every change stored in its order when the room had slept', async () => {
    const { seat, sleeps, stored } = await room();
    const [me, bea] = [seat('edit'), seat('edit', HOST)];
    await sleeps();
    const before = stored();
    const updates = typing('a', 'ab', 'abc');

    for (const update of updates) me.change(update);
    await quiet();

    const received = bea.heard.filter((f) => f.op?.kind === 'text-document');
    expect(received.map((f) => f.op!.update)).toEqual(updates.map((u) => base64OfBytes(u)));
    expect(stored()).toBe(before + 1);
  });
});

describe('a room', () => {
  it.each(['view', 'edit'] as const)('costs nothing by joining and looking (%s)', async (level) => {
    const { net, seat, sleeps } = await room();
    // The first who ever joins has the room store its order, a row in its life.
    seat(level);
    await quiet();
    await sleeps();
    const before = net.rows.used(GUEST);
    const me = seat(level);
    me.say({ kind: 'sync', epoch: 'e', lastSeq: 0 });
    for (const kind of PRESENCE_OP_KINDS)
      if (kind !== 'select' && kind !== 'poll-answer')
        me.say({ kind: 'op', op: { kind, ...ABOUT } });
    await vi.advanceTimersByTimeAsync(0);

    expect(vi.getTimerCount()).toBe(0);
    expect(net.rows.used(GUEST)).toBe(before);
  });

  it.each(['select', 'text-document', 'facilitator'])(
    'charges whoever keeps it awake with a %s that writes nothing new',
    async (kind) => {
      const { net, seat } = await room();
      const me = seat('edit');
      const frame =
        kind === 'facilitator'
          ? { kind, action: 'none' }
          : { kind: 'op', op: { kind, tabId: 't', ids: [], update: base64OfBytes(NOTHING) } };
      me.change(typing('a')[0]!);
      await quiet();
      const before = net.rows.used(GUEST);

      const minutes = 10;
      for (let s = 0; s < minutes * 60; s++) {
        me.say(frame);
        await vi.advanceTimersByTimeAsync(1_000);
      }
      await quiet();

      const awake = (minutes * 60_000) / MS_AWAKE_PER_ROW;
      expect(net.rows.used(GUEST) - before).toBeGreaterThanOrEqual(awake);
    },
  );
});

describe('a request the room waits for', () => {
  it.each(['outline', 'route'] as const)('is charged to whoever asked (%s)', async (asked) => {
    const { net, handle } = await room();
    const { documentRoom } = await import('../document-room/document-client');
    await quiet();
    const before = net.rows.used(GUEST);
    const TAKES_MS = 10_000;
    const slowly = () => new Promise<never>((done) => setTimeout(done, TAKES_MS));
    vi.spyOn(handle.room, asked).mockImplementation(slowly);
    const rows = new RequestRows(rowLedger(net.env)!, Payer.read(GUEST)!, 'read', 0);

    void underTally(rows, () => {
      const his = documentRoom(net.env, 'd');
      const request = new Request('https://docs.nu/api/documents/d');
      return asked === 'route' ? his.route(request, NO_ONE_IDENTITY) : his.outline();
    });
    await vi.advanceTimersByTimeAsync(TAKES_MS);

    expect(net.rows.used(GUEST) - before).toBe(TAKES_MS / MS_AWAKE_PER_ROW);
  });
});

describe('the frames of a session', () => {
  const POINTER = { kind: 'op', op: { kind: 'cursor', tabId: 't', x: 1, y: 1 } };

  it('are paid for by its payer, whatever is in them', async () => {
    const { net, seat } = await room();
    const me = seat('view');
    await quiet();
    const before = net.rows.used(GUEST);

    const ODD = [
      '{',
      'null',
      '5',
      'x'.repeat(300_000),
      new ArrayBuffer(8),
      JSON.stringify(POINTER),
    ];
    for (let i = 0; i < FRAMES_PAID_AHEAD; i++) me.send(ODD[i % ODD.length]!);
    await vi.advanceTimersByTimeAsync(0);

    expect(net.rows.used(GUEST) - before).toBe(ROWS_PAID_AHEAD);
    expect(me.closed).toEqual([]);
  });

  it('go on past the ceiling, and end with the grace, for that payer alone', async () => {
    const { net, seat } = await room();
    const [me, mine, host] = [seat('view'), seat('edit'), seat('edit', HOST)];
    full(net);
    for (let i = 0; i < FRAMES_PAID_AHEAD; i++) me.say(POINTER);
    await vi.advanceTimersByTimeAsync(0);
    expect(me.closed).toEqual([]);

    net.rows.of(GUEST).settle(GUEST, 0, PAYER_GRACE_ROWS);
    for (let i = 0; i < FRAMES_PAID_AHEAD; i++) me.say(POINTER);
    await vi.advanceTimersByTimeAsync(0);

    expect([me.closed, mine.closed, host.closed]).toEqual([[1013], [1013], []]);
  });

  it('sent on after the room closed it end every connection, with all that waited stored', async () => {
    const { net, handle, seat, stored } = await room();
    const [me, host] = [seat('view'), seat('edit', HOST)];
    net.rows.of(GUEST).settle(GUEST, 0, PAYER_ROWS_PER_DAY.guest + PAYER_GRACE_ROWS);
    for (let i = 0; i < FRAMES_PAID_AHEAD; i++) me.say(POINTER);
    await vi.advanceTimersByTimeAsync(0);
    const before = stored();
    host.change(typing('a')[0]!);

    for (let i = 0; i < FRAMES_PAID_AHEAD - 1; i++) me.say(POINTER);
    await vi.advanceTimersByTimeAsync(0);
    expect(handle.sockets).toHaveLength(2);
    expect(stored()).toBe(before);
    me.say(POINTER);
    await vi.advanceTimersByTimeAsync(0);

    expect(handle.sockets).toEqual([]);
    expect(stored()).toBe(before + 1);
  });
});

describe('whoever leaves', () => {
  it('pays for it himself, and nothing when he had nothing selected', async () => {
    const { net, seat, written } = await room();
    seat('edit', HOST).change(typing('a')[0]!);
    await quiet();
    const [looked, selected] = [seat('edit'), seat('edit')];
    selected.say({ kind: 'op', op: { kind: 'select', tabId: 't', elementIds: ['e'] } });
    await quiet();
    const [host, rows] = [net.rows.used(HOST), written()];

    looked.leaves();
    await vi.advanceTimersByTimeAsync(0);
    expect({ rows: written() - rows, timers: vi.getTimerCount() }).toEqual({ rows: 0, timers: 0 });

    selected.leaves();
    await quiet();
    expect(written()).toBe(rows + 1);
    expect(net.rows.used(HOST)).toBe(host);
  });
});
