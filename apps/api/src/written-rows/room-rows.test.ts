import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HELD_PAUSE_MS, MS_AWAKE_PER_ROW } from './ceilings';
import type { RowLedger } from './ledger-client';
import { Payer } from './payer';
import { meteredStorage, ROOM_HOLDS_ROWS, ROOM_RESTS_MS, RoomRows } from './room-rows';
import { reserveRows, WritesPausedError } from './tally';
import { rowsToKeep } from './weigh';

// docs/specs/016-platform/written-rows.md "In a room".

const GUEST: Payer = { group: 'guest', key: 'g' };
const ANN: Payer = { group: 'account', key: 'ann' };
const NOW = Date.UTC(2026, 11, 24);
/** What the quiet moment itself costs, which the room waits for awake. */
const ONE_REST = ROOM_RESTS_MS / MS_AWAKE_PER_ROW;

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => vi.useRealTimers());

function room({ until = null as number | null, hears = true } = {}) {
  const used = new Map<string, number>();
  const add = (payer: Payer, rows: number) =>
    used.set(payer.key, (used.get(payer.key) ?? 0) + rows);
  const state = { until, hears, goesOnUntil: null as number | null, bytes: 0 };
  const ledger = {
    take: vi.fn(async (payer: Payer, rows: number) => {
      if (state.until !== null) return { ok: false as const, until: state.until };
      add(payer, rows);
      return { ok: true as const };
    }),
    settle: vi.fn(async (payer: Payer, held: number, written: number) => {
      if (state.hears) add(payer, written - held);
      return state.hears;
    }),
    spend: vi.fn(async (payer: Payer, rows: number) => {
      add(payer, rows);
      return state.goesOnUntil === null
        ? { ok: true as const }
        : { ok: false as const, until: state.goesOnUntil };
    }),
  } satisfies RowLedger;
  const kept = new Map<string, unknown>();
  const kv = {
    get: (key: string) => kept.get(key),
    put: (key: string, value: unknown) => void kept.set(key, value),
  };
  const sql = {
    get databaseSize() {
      return state.bytes;
    },
  };
  const storage = { kv, sql } as unknown as DurableObjectStorage;
  const answered = vi.fn();
  const quiet = vi.fn<() => void>();
  const stopped = vi.fn();
  return {
    answered,
    quiet,
    stopped,
    rows: new RoomRows(ledger, storage, { answered, quiet, stopped }),
    wake: () => new RoomRows(ledger, storage),
    ledger,
    used,
    state,
    kept,
  };
}

describe("a room's written rows", () => {
  it('are told once the room is quiet, for each who wrote', async () => {
    const { rows, used, ledger } = room();
    rows.run(GUEST, () => rows.add(3));
    rows.run(ANN, () => rows.add(5));
    rows.run(GUEST, () => rows.add(4));
    expect(ledger.settle).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(ROOM_RESTS_MS);

    expect(Object.fromEntries(used)).toEqual({ g: 7 + ONE_REST, ann: 5 });
    expect(ledger.settle).toHaveBeenCalledTimes(2);
  });

  it('are told at once when they are many', async () => {
    const { rows, used } = room();
    rows.run(GUEST, () => {
      rows.add(4_000);
      rows.add(1_000);
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(used.get('g')).toBe(5_000 + ONE_REST);
  });

  it('are asked for in advance and given back', async () => {
    const { rows, used } = room();
    expect(rows.pausedUntil(GUEST)).toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    expect(used.get('g')).toBe(ROOM_HOLDS_ROWS);
    rows.run(GUEST, () => rows.add(30));

    await vi.advanceTimersByTimeAsync(ROOM_RESTS_MS);

    expect(used.get('g')).toBe(30 + ONE_REST);
  });

  it('stop for one who is paused, until he may again, and for nobody else', async () => {
    const { rows, state } = room({ until: NOW + 60_000 });
    await rows.awaited(GUEST);
    expect(rows.pausedUntil(GUEST)).toBe(NOW + 60_000);
    state.until = null;
    await rows.awaited(ANN);
    expect(rows.pausedUntil(ANN)).toBeNull();
    vi.setSystemTime(NOW + 60_001);
    expect(rows.pausedUntil(GUEST)).toBeNull();
  });

  it('are not asked for again until the moment a refusal named', async () => {
    const { rows, state, ledger, answered } = room({ until: NOW + 8 * 3_600_000 });
    await rows.awaited(GUEST);
    state.until = null;
    await vi.advanceTimersByTimeAsync(7 * 3_600_000);
    expect(rows.awaited(GUEST)).toBeNull();
    expect(rows.pausedUntil(GUEST)).toBe(NOW + 8 * 3_600_000);
    expect(ledger.take).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(3_600_000);
    await rows.awaited(GUEST);
    expect(rows.pausedUntil(GUEST)).toBeNull();
    expect(answered.mock.calls).toEqual([
      [GUEST, NOW + 8 * 3_600_000],
      [GUEST, 0],
    ]);
  });

  it('wait for the first answer since the room woke, and for no other', async () => {
    const { rows, ledger } = room();
    const first = rows.awaited(GUEST);
    expect(first).not.toBeNull();
    expect(rows.awaited(GUEST)).toBe(first);
    await first;
    expect(rows.awaited(GUEST)).toBeNull();
    expect(rows.awaited(Payer.house)).toBeNull();
    expect(ledger.take).toHaveBeenCalledTimes(1);
  });

  it('are kept and told again when the counter did not hear them', async () => {
    const { rows, used, state } = room({ hears: false });
    rows.run(GUEST, () => rows.add(30));
    await vi.advanceTimersByTimeAsync(ROOM_RESTS_MS);
    expect(used.get('g')).toBeUndefined();
    state.hears = true;
    await vi.advanceTimersByTimeAsync(ROOM_RESTS_MS);
    expect(used.get('g')).toBe(30 + 2 * ONE_REST);
  });

  it('make the next large step wait until they are counted, and refuse it past the ceiling', async () => {
    const { rows, state } = room();
    rows.run(GUEST, () => rows.add(1_000_000));
    await rows.run(GUEST, async () => {
      expect(rows.owesMuch).toBe(true);
      await rows.ready();
    });
    state.until = NOW + 60_000;
    rows.run(GUEST, () => rows.add(1_000_000));
    await expect(rows.run(GUEST, () => rows.ready())).rejects.toBeInstanceOf(WritesPausedError);
  });

  it('never hold up work that has begun to write', () => {
    const { rows } = room();
    rows.run(GUEST, () => {
      rows.add(1_000_000);
      expect(rows.owesMuch).toBe(false);
    });
  });

  it('are reserved for a step its request does not show', async () => {
    const { rows, ledger, state } = room();
    await rows.run(GUEST, () => reserveRows(50_000));
    expect(ledger.take).toHaveBeenCalledWith(GUEST, 50_000 + ROOM_HOLDS_ROWS, 'known');
    await vi.advanceTimersByTimeAsync(ROOM_RESTS_MS);
    state.until = NOW + 60_000;
    await expect(rows.run(GUEST, () => reserveRows(50_000))).rejects.toThrow('writes_paused');
  });

  it('of the after-work are for whoever wrote last, also after the room slept', async () => {
    const { rows, wake, used } = room();
    rows.run(ANN, () => rows.add(1));
    rows.rememberPayer();
    await rows.settle();

    const woken = wake();
    woken.runAfterWork(() => woken.add(9));
    await woken.settle();

    expect(used.get('ann')).toBe(10 + 2 * ONE_REST);
  });
});

describe('what a room keeps', () => {
  const MB = 1_000_000;
  /** `payer` writes a row that leaves the room holding `bytes`. */
  const holds = ({ rows, state }: ReturnType<typeof room>, payer: Payer, bytes: number) =>
    rows.run(payer, () => {
      state.bytes = bytes;
      rows.add(1);
    });
  const rested = () => vi.advanceTimersByTimeAsync(ROOM_RESTS_MS);

  it('is paid for in rows by whoever adds it, all he writes in one go at once', async () => {
    const at = room();
    at.rows.run(GUEST, () => {
      at.state.bytes = 3 * MB;
      at.rows.add(1);
      at.state.bytes = 5 * MB;
      at.rows.add(1);
    });
    await rested();
    holds(at, ANN, 6 * MB);
    await rested();

    expect(Object.fromEntries(at.used)).toEqual({
      g: 2 + rowsToKeep(5 * MB) + ONE_REST,
      ann: 1 + rowsToKeep(MB) + ONE_REST,
    });
  });

  it('makes room as it goes, and is paid for again only past the most it was', async () => {
    const at = room();
    holds(at, GUEST, 5 * MB);
    await rested();
    const paid = at.used.get('g')!;

    for (const bytes of [MB, 5 * MB]) {
      holds(at, GUEST, bytes);
      await rested();
    }
    expect(at.used.get('g')).toBe(paid + 2 * (1 + ONE_REST));

    holds(at, GUEST, 6 * MB);
    await rested();
    expect(at.used.get('g')).toBe(paid + 3 * (1 + ONE_REST) + rowsToKeep(MB));
  });

  it('is not paid for again as the room wakes', async () => {
    const at = room();
    at.state.bytes = 5 * MB;
    const woken = at.wake();
    woken.run(GUEST, () => woken.add(1));
    await rested();
    expect(at.used.get('g')).toBe(1 + ONE_REST);
  });

  it("is nobody's where the room lays its own tables", async () => {
    const at = room();
    at.rows.run(GUEST, () => {
      at.rows.layTables(() => {
        at.state.bytes = 0.7 * MB;
        at.rows.add(3);
      });
      at.state.bytes += MB;
      at.rows.add(1);
    });
    await rested();
    expect(at.used.get('g')).toBe(4 + rowsToKeep(MB) + ONE_REST);
  });
});

describe("a room's time awake", () => {
  const nothing = () => {};

  it('is paid for once, whatever waits at the same time', async () => {
    const { rows, used } = room();
    rows.run(GUEST, () => {
      rows.after(1_000, nothing);
      rows.after(4_000, nothing);
      rows.after(3_000, nothing);
    });
    await rows.settle();
    expect(used.get('g')).toBe(4_000 / MS_AWAKE_PER_ROW);
  });

  it('is paid for by whoever keeps the room awake longer', async () => {
    const { rows, used } = room();
    rows.run(ANN, () => rows.after(3_000, nothing));
    await vi.advanceTimersByTimeAsync(1_000);
    rows.run(GUEST, () => rows.after(6_000, nothing));
    await rows.settle();
    expect(Object.fromEntries(used)).toEqual({
      ann: 3_000 / MS_AWAKE_PER_ROW,
      g: 4_000 / MS_AWAKE_PER_ROW,
    });
  });

  it('goes on counting while the room never falls quiet', async () => {
    const { rows, used } = room();
    const seconds = 600;
    for (let s = 0; s < seconds; s++) {
      rows.run(GUEST, () => rows.stir());
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(used.get('g')).toBeGreaterThan((seconds * 1_000) / MS_AWAKE_PER_ROW - 2 * 200);
  });

  it('ends a moment after the last thing that happened', async () => {
    const { rows, used } = room();
    rows.run(GUEST, () => rows.add(1));
    await vi.advanceTimersByTimeAsync(ROOM_RESTS_MS);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(used.get('g')).toBe(1 + ONE_REST);
  });

  it('is not made longer by what the room writes once it is quiet', async () => {
    const { rows, used, quiet } = room();
    quiet.mockImplementation(() => rows.add(2));
    rows.run(GUEST, () => rows.add(1));
    await vi.advanceTimersByTimeAsync(ROOM_RESTS_MS);
    expect(vi.getTimerCount()).toBe(0);
    expect(quiet).toHaveBeenCalledTimes(1);
    expect(used.get('g')).toBe(1 + 2 + ONE_REST);
  });

  it('costs nothing where nobody counts, and the quiet moment comes all the same', async () => {
    const quiet = vi.fn<() => void>();
    const rows = new RoomRows(null, {} as never, { quiet });
    rows.stir();
    const callOff = rows.after(100, () => expect.unreachable());
    callOff();
    await vi.advanceTimersByTimeAsync(ROOM_RESTS_MS);
    expect(quiet).toHaveBeenCalledTimes(1);
  });
});

describe("a room's storage with its rows counted", () => {
  it('counts statements, entries and alarms, and not what is read', async () => {
    const calls: string[] = [];
    const noted =
      <T>(name: string, answer: T) =>
      (..._args: unknown[]): T => {
        calls.push(name);
        return answer;
      };
    const storage = {
      put: noted('put', Promise.resolve()),
      get: noted('get', Promise.resolve(1)),
      delete: noted('delete', Promise.resolve(true)),
      setAlarm: noted('setAlarm', Promise.resolve()),
      deleteAlarm: noted('deleteAlarm', Promise.resolve()),
      kv: {
        put: noted('kv.put', undefined),
        get: noted('kv.get', 2),
        delete: noted('kv.delete', true),
      },
      sql: {
        exec: (query: string) => ({ rowsWritten: query.startsWith('INSERT') ? 7 : 0 }),
        databaseSize: 9,
      },
    } as unknown as DurableObjectStorage;
    let written = 0;
    const metered = meteredStorage(storage, (rows) => void (written += rows));

    await metered.get('a');
    metered.kv.get('a');
    metered.sql.exec('SELECT 1');
    expect(written).toBe(0);
    await metered.put('a', 1);
    await metered.put({ a: 1, b: 2 });
    await metered.delete(['a', 'b']);
    await metered.setAlarm(1);
    await metered.deleteAlarm();
    metered.kv.put('a', 1);
    metered.kv.delete('a');
    metered.sql.exec('INSERT');

    expect(written).toBe(1 + 2 + 2 + 1 + 1 + 1 + 1 + 7);
    expect(metered.sql.databaseSize).toBe(9);
    expect(calls).toHaveLength(9);
  });
});

describe('a request the room waits for', () => {
  const takes = (ms: number) => () => new Promise<void>((done) => setTimeout(done, ms));

  it('is paid for by the time it takes, and keeps the room awake no longer', async () => {
    const { rows, used } = room();
    void rows.serve(GUEST, takes(10_000));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(used.get('g')).toBe(10_000 / MS_AWAKE_PER_ROW);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is paid for when it fails too', async () => {
    const { rows, used } = room();
    const failed = rows.serve(GUEST, async () => {
      await takes(2_000)();
      throw new Error('no answer');
    });
    const caught = expect(failed).rejects.toThrow('no answer');
    await vi.advanceTimersByTimeAsync(2_000);
    await caught;
    expect(used.get('g')).toBe(2_000 / MS_AWAKE_PER_ROW);
  });

  it('pays once for the time it shares with another', async () => {
    const { rows, used } = room();
    void rows.serve(GUEST, takes(10_000));
    void rows.serve(ANN, takes(12_000));
    await vi.advanceTimersByTimeAsync(12_000);
    expect(Object.fromEntries(used)).toEqual({
      g: 10_000 / MS_AWAKE_PER_ROW,
      ann: 2_000 / MS_AWAKE_PER_ROW,
    });
  });

  it('adds up while it is short', async () => {
    const { rows, ledger } = room();
    for (let i = 0; i < 4; i++) {
      expect(ledger.spend).not.toHaveBeenCalled();
      void rows.serve(GUEST, takes(250));
      await vi.advanceTimersByTimeAsync(250);
    }
    expect(ledger.spend).toHaveBeenCalledExactlyOnceWith(GUEST, 1_000 / MS_AWAKE_PER_ROW);
  });
});

describe('what goes on past a ceiling in a room', () => {
  it('is told at once, one call at a time, and keeps no timer waiting', async () => {
    const { rows, ledger, used } = room();
    rows.spend(GUEST, 10);
    rows.spend(GUEST, 10);
    rows.spend(GUEST, 10);
    expect(ledger.spend).toHaveBeenCalledExactlyOnceWith(GUEST, 10);

    await vi.advanceTimersByTimeAsync(0);

    expect(ledger.spend.mock.calls).toEqual([
      [GUEST, 10],
      [GUEST, 20],
    ]);
    expect(used.get('g')).toBe(30);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops for the payer whose grace is over, and only for the day', async () => {
    const { rows, state, stopped } = room();
    state.goesOnUntil = NOW + HELD_PAUSE_MS;
    rows.spend(GUEST, 10);
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).not.toHaveBeenCalled();

    state.goesOnUntil = NOW + HELD_PAUSE_MS + 1;
    rows.spend(GUEST, 10);
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toHaveBeenCalledExactlyOnceWith(GUEST);
  });

  it('is nothing where nobody counts', () => {
    const storage = { kv: { get: () => undefined } } as unknown as Pick<DurableObjectStorage, 'kv'>;
    expect(() => new RoomRows(null, storage).spend(GUEST, 10)).not.toThrow();
  });
});
