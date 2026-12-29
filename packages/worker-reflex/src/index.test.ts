import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROOM, SCHEDULE, tellOfWorker, type WorkerSurroundings } from './index';

// docs/specs/017-telemetry/reflex.md "The Workers".

const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const SECRET = 'Salary-of-Anna';

type Told = { runs: number; errors: { step: string; words?: string; times?: number }[] };

let sent: string[];
let log: { error: ReturnType<typeof vi.fn<(...said: unknown[]) => void>> };

const workerWith = (given: Partial<WorkerSurroundings> = {}) =>
  tellOfWorker({
    reflex: 'https://reflex.example/webber/livedoc',
    key: 'a-key',
    version: COMMIT,
    waitUntil: () => {},
    isAnOutage: (thrown) => thrown.message.startsWith('D1_ERROR: D1 DB is overloaded'),
    log,
    ...given,
  });

/** All that Reflex got once what waits is sent, as one. */
async function told(): Promise<Told> {
  await vi.advanceTimersByTimeAsync(10_000);
  const messages = sent.map((message) => JSON.parse(message) as Told);
  return {
    runs: messages.reduce((all, { runs }) => all + runs, 0),
    errors: messages.flatMap(({ errors }) => errors),
  };
}

const ok = () => Promise.resolve(new Response('{}'));
const broken = () => Promise.resolve(new Response('{}', { status: 500 }));

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  log = { error: vi.fn<(...said: unknown[]) => void>() };
  vi.stubGlobal('fetch', (_to: string, { body }: { body: string }) => {
    sent.push(body);
    return Promise.resolve(new Response(null, { status: 204 }));
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a request that is answered', () => {
  it('is counted, without a word of its path', async () => {
    const worker = workerWith();

    const response = await worker.answering(`/api/documents/${SECRET}`, ok);

    expect(response.status).toBe(200);
    expect(await told()).toEqual({ runs: 1, errors: [] });
    expect(sent.join()).not.toContain(SECRET);
  });

  it('is an error of its route when it broke and nobody logged why', async () => {
    await workerWith().answering(`/api/documents/${SECRET}`, broken);

    expect((await told()).errors).toEqual([{ step: '/api/documents', on: {} }]);
  });

  it('goes along without a key, as to a Reflex at home', async () => {
    await workerWith({ key: undefined }).answering('/api/documents', ok);

    expect((await told()).runs).toBe(1);
  });

  it('is no error when the api cannot do it for now', async () => {
    await workerWith().answering('/api/documents', () =>
      Promise.resolve(new Response('{}', { status: 503 })),
    );

    expect(await told()).toEqual({ runs: 1, errors: [] });
  });

  it('tells an error once, though it is logged twice and answered with 500', async () => {
    const worker = workerWith();
    const thrown = new TypeError(`Cannot read properties of undefined (reading '${SECRET}')`);

    await worker.answering(`/api/share/${SECRET}`, () => {
      log.error('[share] failed', thrown);
      log.error('api error', thrown);
      return broken();
    });

    const { errors } = await told();
    expect(errors).toMatchObject([
      { step: '/api/share', words: "Cannot read properties of undefined (reading '[name]')" },
    ]);
    expect(errors[0]!.times).toBeUndefined();
    expect(sent.join()).not.toContain(SECRET);
  });
});

describe('a line in the log', () => {
  it('is still written', () => {
    const written = log.error;
    workerWith();

    log.error('[blob-store] sweep failed', 42);

    expect(written).toHaveBeenCalledWith('[blob-store] sweep failed', 42);
  });

  it('is an error of the route that it was written in, with no word of it told', async () => {
    const worker = workerWith();

    await worker.answering('/api/ai/summary', () => {
      log.error(`[ai] provider said ${SECRET}`, null, { error: `Error: ${SECRET}` });
      return ok();
    });

    expect(await told()).toEqual({ runs: 1, errors: [{ step: '/api/ai', on: {} }] });
    expect(sent.join()).not.toContain(SECRET);
  });

  it('keeps what D1 said of a statement, without the column', async () => {
    workerWith().during(SCHEDULE, () => {
      log.error('sweep failed', { error: 'Error: D1_ERROR: no such column: owner_id' });
    });

    expect((await told()).errors).toMatchObject([
      { step: SCHEDULE, words: 'no such column: [column]' },
    ]);
  });

  it('is of a room when no request belongs to it', async () => {
    workerWith();

    log.error('[room] frame.failed', new Error('x'));

    expect((await told()).errors).toMatchObject([{ step: ROOM }]);
  });

  it.each([
    ['as it was thrown', new Error('D1_ERROR: D1 DB is overloaded.')],
    ['in words', { error: 'Error: D1_ERROR: D1 DB is overloaded.' }],
  ])('is not told of an outage, %s', async (_how, said) => {
    workerWith();

    log.error('[d1] unavailable', said);

    expect((await told()).errors).toEqual([]);
  });
});

describe('an event that the Worker counts itself', () => {
  it('is told in the words of Reflex', async () => {
    const worker = workerWith();

    worker.event('Email', 'Sent', 'SignInCode');
    worker.event('Session', 'SignedUp');
    worker.event('Page', 'View', '/document');

    await told();
    expect(sent.map((message) => (JSON.parse(message) as { events: unknown }).events)).toEqual([
      [
        ['Email', 'Sent', 'SignInCode'],
        ['Session', 'SignedUp', 'Plain'],
      ],
    ]);
  });
});

describe('a Durable Object', () => {
  class Room {
    kept = 'kept';
    fetch() {
      return Promise.reject(new Error(SECRET));
    }
    webSocketMessage(message: string) {
      if (message === 'broken') throw new RangeError('Maximum call stack size exceeded');
      return `${this.kept} ${message}`;
    }
    alarm() {
      return Promise.reject(new Error('D1_ERROR: D1 DB is overloaded.'));
    }
  }

  const roomOf = (given?: Partial<WorkerSurroundings>) => {
    class Own extends Room {
      override fetch() {
        return super.fetch();
      }
      override webSocketMessage(message: string) {
        return super.webSocketMessage(message);
      }
      override alarm() {
        return super.alarm();
      }
    }
    return new (workerWith(given).hearing(Own))();
  };

  it('answers as before', () => {
    expect(roomOf().webSocketMessage('hello')).toBe('kept hello');
  });

  it('tells what nothing caught, and hands it on', async () => {
    const room = roomOf();

    expect(() => room.webSocketMessage('broken')).toThrow(RangeError);
    await expect(room.fetch()).rejects.toThrow(SECRET);

    expect((await told()).errors).toMatchObject([
      { step: ROOM, words: 'Maximum call stack size exceeded' },
      { step: ROOM },
    ]);
    expect(sent.join()).not.toContain(SECRET);
  });

  it('is silent about an outage', async () => {
    await expect(roomOf().alarm()).rejects.toThrow('overloaded');

    expect((await told()).errors).toEqual([]);
  });
});

describe('a Worker that nobody told where Reflex is', () => {
  it.each([{ reflex: undefined }, { version: undefined }])('tells nothing: %o', async (given) => {
    const written = log.error;
    const worker = workerWith(given);
    class Room {
      alarm() {}
    }

    await worker.answering('/api/documents', broken);
    worker.during(SCHEDULE, () => log.error('failed'));
    worker.event('Email', 'Sent', 'SignInCode');

    expect(worker.hearing(Room)).toBe(Room);
    expect(log.error).toBe(written);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sent).toEqual([]);
  });
});
