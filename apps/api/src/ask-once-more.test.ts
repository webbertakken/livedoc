import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  askOnceMore,
  d1FailureMarks,
  jitteredWait,
  readRetryingD1,
  roomFailureMarks,
  withReadRetry,
  writeOnceMore,
  ASK_ONCE_MORE_DELAY_MS,
} from './ask-once-more';

// docs/specs/015-api/api.md "When a request fails", "A read asks once more" and "A write that is the same twice asks
// once more": what the platform failed is asked once more after a short jittered wait; never a write unasked, never an
// overloaded one, and each retry is logged.

const noWait = async () => {};
const marked = (message: string, marks: { retryable?: boolean; overloaded?: boolean } = {}) =>
  Object.assign(new Error(message), marks);

let logs: string[];
beforeEach(() => {
  logs = [];
  vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void logs.push(String(line)));
  vi.spyOn(console, 'error').mockImplementation((line: unknown) => void logs.push(String(line)));
});

describe('askOnceMore', () => {
  it('asks once more after a retryable failure, and logs that the retry mended it', async () => {
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(marked('internal error; reference = abc', { retryable: true }))
      .mockResolvedValueOnce('answer');
    const wait = vi.fn(noWait);
    await expect(askOnceMore('room', run, roomFailureMarks, wait)).resolves.toBe('answer');
    expect(run).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledOnce();
    expect(logs).toEqual([
      '[ask-once-more] kind=room retryable=true overloaded=false retried=true outcome=ok error="internal error; reference = abc"',
    ]);
  });

  it('asks only once more, and throws the second failure, logged as failed', async () => {
    const second = marked('internal error; reference = def', { retryable: true });
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(marked('internal error; reference = abc', { retryable: true }))
      .mockRejectedValueOnce(second);
    await expect(askOnceMore('room', run, roomFailureMarks, noWait)).rejects.toBe(second);
    expect(run).toHaveBeenCalledTimes(2);
    // The error goes with the line: Reflex is told of a fault, never of an outage (docs/specs/017-telemetry/reflex.md).
    expect(console.error).toHaveBeenCalledWith(expect.any(String), second);
    expect(logs).toEqual([
      '[ask-once-more] kind=room retryable=true overloaded=false retried=true outcome=failed error="internal error; reference = abc"',
    ]);
  });

  it('never asks again when the failure is overloaded, even if retryable', async () => {
    const overloaded = marked('too many requests', { retryable: true, overloaded: true });
    const run = vi.fn<() => Promise<string>>().mockRejectedValueOnce(overloaded);
    await expect(askOnceMore('room', run, roomFailureMarks, noWait)).rejects.toBe(overloaded);
    expect(run).toHaveBeenCalledOnce();
    expect(logs).toEqual([]);
  });

  it("never asks again when the failure is the object's own, not marked retryable", async () => {
    const own = Object.assign(new Error('bad input'), { remote: true });
    const run = vi.fn<() => Promise<string>>().mockRejectedValueOnce(own);
    await expect(askOnceMore('room', run, roomFailureMarks, noWait)).rejects.toBe(own);
    expect(run).toHaveBeenCalledOnce();
  });
});

describe('roomFailureMarks', () => {
  it("reads a Durable Object error's marks, and none from anything else", () => {
    expect(roomFailureMarks(marked('x', { retryable: true }))).toEqual({
      retryable: true,
      overloaded: false,
    });
    expect(roomFailureMarks(marked('x', { overloaded: true }))).toEqual({
      retryable: false,
      overloaded: true,
    });
    expect(roomFailureMarks('a string')).toEqual({ retryable: false, overloaded: false });
    expect(roomFailureMarks(null)).toEqual({ retryable: false, overloaded: false });
  });
});

describe('d1FailureMarks', () => {
  it.each([
    'D1_ERROR: D1 DB reset because its code was updated.',
    'D1_ERROR: Internal error while starting up D1 DB storage caused object to be reset.',
    'D1_ERROR: Internal error in D1 DB storage caused object to be reset.',
    'D1_ERROR: Network connection lost.',
    'D1_ERROR: Replica disconnected from primary.',
    'D1_ERROR: Cannot resolve D1 DB due to transient issue on remote node.',
    'D1_ERROR: internal error; reference = ifbhb9lvdcq8lneflcvslun7',
    'Network connection lost.',
    'internal error; reference = 3uc3on2vd94c6pihdd7m5nat',
  ])('retries %s', (message) => {
    expect(d1FailureMarks(new Error(message))).toEqual({ retryable: true, overloaded: false });
  });

  it.each([
    'D1_ERROR: D1 DB is overloaded. Requests queued for too long.',
    "D1_ERROR: Your account has exceeded D1's free tier daily row read limit.",
    'D1_ERROR: UNIQUE constraint failed: documents.id',
    'D1_ERROR: D1 DB storage operation exceeded timeout which caused object to be reset.',
    'D1_ERROR: Exceeded maximum DB size.',
    'internal error',
  ])('never retries %s', (message) => {
    expect(d1FailureMarks(new Error(message)).retryable).toBe(false);
  });

  it('marks an overloaded D1 so', () => {
    expect(d1FailureMarks(new Error('D1_ERROR: D1 DB is overloaded. Requests queued.'))).toEqual({
      retryable: false,
      overloaded: true,
    });
    expect(d1FailureMarks(42)).toEqual({ retryable: false, overloaded: false });
  });
});

describe('jitteredWait', () => {
  it('waits the delay plus up to as much again', async () => {
    vi.useFakeTimers();
    try {
      let done = false;
      void jitteredWait(() => 0.5).then(() => (done = true));
      await vi.advanceTimersByTimeAsync(ASK_ONCE_MORE_DELAY_MS * 1.5 - 1);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

// A D1 binding whose statements fail as told, recording what ran.
function fakeD1(failFirst: Error | null) {
  const ran: string[] = [];
  let failing = failFirst;
  const once = async <T>(sql: string, answer: T): Promise<T> => {
    ran.push(sql);
    if (failing) {
      const err = failing;
      failing = null;
      throw err;
    }
    return answer;
  };
  type Statement = { sql: string; bind: (...v: unknown[]) => Statement } & Record<
    'first' | 'all' | 'raw' | 'run',
    () => Promise<unknown>
  >;
  const statement = (sql: string): Statement => ({
    sql,
    bind: () => statement(sql),
    first: () => once(sql, { n: 1 }),
    all: () => once(sql, { results: [] }),
    raw: () => once(sql, [[1]]),
    run: () => once(sql, { success: true }),
  });
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: (statements: Statement[]) =>
      once(
        statements.map((s) => s.sql).join('; '),
        statements.map(() => ({ results: [] })),
      ),
    exec: (sql: string) => once(sql, { count: 1 }),
  };
  return { db: db as unknown as D1Database, ran };
}

const blip = () => new Error('D1_ERROR: Network connection lost.');

describe('readRetryingD1', () => {
  it.each(['first', 'all', 'raw'] as const)('asks a SELECT once more on %s', async (method) => {
    const { db, ran } = fakeD1(blip());
    const statement = readRetryingD1(db, noWait).prepare('SELECT 1 FROM documents WHERE id = ?');
    const bound = statement.bind('d1');
    const reads = { first: () => bound.first(), all: () => bound.all(), raw: () => bound.raw() };
    await expect(reads[method]()).resolves.toBeDefined();
    expect(ran).toHaveLength(2);
    expect(logs).toEqual([
      '[ask-once-more] kind=d1 retryable=true overloaded=false retried=true outcome=ok error="D1_ERROR: Network connection lost."',
    ]);
  });

  it.each([
    ['WITH due AS (SELECT 1) SELECT * FROM due', 2],
    ['WITH due AS (SELECT 1) DELETE FROM t WHERE id IN (SELECT * FROM due)', 1],
    ['with due AS (SELECT 1) insert INTO t SELECT * FROM due', 1],
    ['WITH due AS (SELECT 1) UPDATE t SET a = 1', 1],
    ['WITH due AS (SELECT 1) REPLACE INTO t SELECT * FROM due', 1],
  ])('asks %s %i times', async (query, times) => {
    const { db, ran } = fakeD1(blip());
    await readRetryingD1(db, noWait)
      .prepare(query)
      .all()
      .catch(() => null);
    expect(ran).toHaveLength(times);
  });

  it('never asks a write again, on run or on a SELECT-shaped insert', async () => {
    const { db, ran } = fakeD1(blip());
    const wrapped = readRetryingD1(db, noWait);
    await expect(wrapped.prepare('INSERT INTO t VALUES (1)').run()).rejects.toThrow('lost');
    const again = fakeD1(blip());
    await expect(readRetryingD1(again.db, noWait).prepare('SELECT 1').run()).rejects.toThrow(
      'lost',
    );
    const insert = fakeD1(blip());
    await expect(
      readRetryingD1(insert.db, noWait).prepare('INSERT INTO t SELECT 1').all(),
    ).rejects.toThrow('lost');
    expect([ran.length, again.ran.length, insert.ran.length]).toEqual([1, 1, 1]);
    expect(logs).toEqual([]);
  });

  it('asks a batch of nothing but SELECTs once more, and never one holding a write', async () => {
    const reads = fakeD1(blip());
    const r = readRetryingD1(reads.db, noWait);
    await r.batch([r.prepare('SELECT 1'), r.prepare('  select 2')]);
    expect(reads.ran).toHaveLength(2);

    const mixed = fakeD1(blip());
    const m = readRetryingD1(mixed.db, noWait);
    await expect(m.batch([m.prepare('SELECT 1'), m.prepare('DELETE FROM t')])).rejects.toThrow(
      'lost',
    );
    expect(mixed.ran).toHaveLength(1);
  });

  it('sends a statement prepared elsewhere as it is, and never asks its batch again', async () => {
    const { db, ran } = fakeD1(blip());
    const elsewhere = db.prepare('SELECT 3');
    await expect(readRetryingD1(db, noWait).batch([elsewhere])).rejects.toThrow('lost');
    expect(ran).toEqual(['SELECT 3']);
  });

  it('never asks an overloaded D1 again', async () => {
    const { db, ran } = fakeD1(new Error('D1_ERROR: D1 DB is overloaded. Requests queued.'));
    await expect(readRetryingD1(db, noWait).prepare('SELECT 1').first()).rejects.toThrow(
      'overloaded',
    );
    expect(ran).toHaveLength(1);
  });

  it('passes everything else through to the binding', async () => {
    const { db, ran } = fakeD1(null);
    Object.assign(db, { label: 'main' });
    const wrapped = readRetryingD1(db, noWait);
    await wrapped.exec('CREATE TABLE t (x)');
    expect(ran).toEqual(['CREATE TABLE t (x)']);
    expect(Reflect.get(wrapped, 'label')).toBe('main');
    expect(Reflect.get(wrapped.prepare('SELECT 1'), 'sql')).toBe('SELECT 1');
  });
});

describe('writeOnceMore', () => {
  it('asks the write named to it once more, on what D1 says to retry', async () => {
    const write = vi.fn<() => Promise<string>>().mockRejectedValueOnce(blip());
    write.mockResolvedValueOnce('written');
    await expect(writeOnceMore(write, noWait)).resolves.toBe('written');
    expect(logs).toEqual([
      '[ask-once-more] kind=d1-write retryable=true overloaded=false retried=true outcome=ok error="D1_ERROR: Network connection lost."',
    ]);
  });

  it.each(['D1_ERROR: UNIQUE constraint failed: t.id', 'D1_ERROR: D1 DB is overloaded.'])(
    'fails at once on %s',
    async (message) => {
      const write = vi.fn<() => Promise<string>>().mockRejectedValue(new Error(message));
      await expect(writeOnceMore(write, noWait)).rejects.toThrow(message);
      expect(write).toHaveBeenCalledOnce();
      expect(logs).toEqual([]);
    },
  );
});

describe('withReadRetry', () => {
  it('gives the same retrying env for the same env, and leaves one without D1 alone', () => {
    const env = { DB: fakeD1(null).db, NAME: 'x' };
    const once = withReadRetry(env);
    expect(withReadRetry(env)).toBe(once);
    expect(once.NAME).toBe('x');
    expect(once.DB).not.toBe(env.DB);
    const bare = { NAME: 'y' };
    expect(withReadRetry(bare)).toBe(bare);
    // A binding that is a getter, not enumerable, as the test rooms install theirs, is still the env's own.
    Object.defineProperty(env, 'ROOMS', { enumerable: false, get: () => 'rooms' });
    expect(Reflect.get(once, 'ROOMS')).toBe('rooms');
  });
});
