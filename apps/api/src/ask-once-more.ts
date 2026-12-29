// What the platform failed asks once more (docs/specs/015-api/api.md "When a request fails"): a D1 read on one of D1's
// documented transient errors, a GET or HEAD to a document's room on a Durable Object error marked retryable, and a
// D1 write that is the same twice, where its caller says so. Once, after a short jittered wait; never an overloaded one.

/** Milliseconds before the second ask, plus up to as much again of jitter (default; safe range 20-500). */
export const ASK_ONCE_MORE_DELAY_MS = 50;

export type FailureMarks = { retryable: boolean; overloaded: boolean };
type Kind = 'd1' | 'd1-write' | 'room';
type Wait = () => Promise<void>;

/** The wait before the second ask: the delay plus a random share of it, so a burst of retries spreads out. */
export function jitteredWait(random: () => number = Math.random): Promise<void> {
  const ms = ASK_ONCE_MORE_DELAY_MS * (1 + random());
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** A Durable Object error's own marks (Cloudflare's error handling): transient, and overloaded. */
export function roomFailureMarks(err: unknown): FailureMarks {
  const marks = (err ?? {}) as { retryable?: unknown; overloaded?: unknown };
  return { retryable: marks.retryable === true, overloaded: marks.overloaded === true };
}

// D1's errors whose documented action is "Retry the operation"
// (https://developers.cloudflare.com/d1/observability/debug-d1/#list-of-d1_errors), and the bare
// `internal error; reference = <id>` D1 and its transport answer in a blip (default: the D1 blip of 24 November 2026).
const D1_TRANSIENT = new RegExp(
  '^(?:D1_ERROR: )?(?:' +
    [
      'D1 DB reset because its code was updated',
      'Internal error while starting up D1 DB storage caused object to be reset',
      'Internal error in D1 DB storage caused object to be reset',
      'Network connection lost',
      'Replica disconnected from primary',
      'Cannot resolve D1 DB due to transient issue on remote node',
      'internal error; reference = ',
    ].join('|') +
    ')',
  'i',
);
const D1_OVERLOADED = /^D1_ERROR: D1 DB is overloaded/i;

export const isD1Overloaded = (err: unknown): boolean =>
  err instanceof Error && D1_OVERLOADED.test(err.message);

export function d1FailureMarks(err: unknown): FailureMarks {
  if (!(err instanceof Error)) return { retryable: false, overloaded: false };
  const overloaded = isD1Overloaded(err);
  return { retryable: !overloaded && D1_TRANSIENT.test(err.message), overloaded };
}

const wordsOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** `run`, and once more (`again`) after `wait` when its failure is marked retryable and not overloaded. */
export async function askOnceMore<T>(
  kind: Kind,
  run: (again: boolean) => Promise<T>,
  marksOf: (err: unknown) => FailureMarks,
  wait: Wait = jitteredWait,
): Promise<T> {
  try {
    return await run(false);
  } catch (err) {
    const marks = marksOf(err);
    if (!marks.retryable || marks.overloaded) throw err;
    const log = (outcome: 'ok' | 'failed') =>
      `[ask-once-more] kind=${kind} retryable=${marks.retryable} overloaded=${marks.overloaded} retried=true outcome=${outcome} error=${JSON.stringify(wordsOf(err))}`;
    await wait();
    try {
      const answer = await run(true);
      console.warn(log('ok'));
      return answer;
    } catch (again) {
      // With the error itself, so that who listens to the log knows an outage from a fault (telling.ts).
      console.error(log('failed'), again);
      throw again;
    }
  }
}

/**
 * A D1 write, asked once more as a read is. A failure does not say whether the write landed, so only for a write that
 * done twice leaves what it leaves once, undoes nothing newer, and answers its caller nothing but a count to log.
 */
export const writeOnceMore = <T>(write: (again: boolean) => Promise<T>, wait?: Wait): Promise<T> =>
  askOnceMore('d1-write', write, d1FailureMarks, wait);

// A statement that only reads: a SELECT (an INSERT ... SELECT starts with INSERT), or a WITH that names no write.
const READ_STATEMENT = /^\s*(?:select\b|with\b(?![\s\S]*\b(?:insert|update|delete|replace)\b))/i;
const READS = new Set(['first', 'all', 'raw']);

/** The same database, its reads asked once more on D1's transient errors; writes pass through untouched. */
export function readRetryingD1(db: D1Database, wait: Wait = jitteredWait): D1Database {
  const sqlOf = new WeakMap<object, string>();
  const real = new WeakMap<object, D1PreparedStatement>();
  const wrap = (statement: D1PreparedStatement, sql: string): D1PreparedStatement => {
    const reads = READ_STATEMENT.test(sql);
    const wrapped = new Proxy(statement, {
      get(target, key) {
        if (key === 'bind') return (...values: unknown[]) => wrap(target.bind(...values), sql);
        const value: unknown = Reflect.get(target, key, target);
        if (typeof value !== 'function') return value;
        const method = (value as (...args: unknown[]) => unknown).bind(target);
        if (!reads || typeof key !== 'string' || !READS.has(key)) return method;
        return (...args: unknown[]) =>
          askOnceMore('d1', () => method(...args) as Promise<unknown>, d1FailureMarks, wait);
      },
    });
    sqlOf.set(wrapped, sql);
    real.set(wrapped, statement);
    return wrapped;
  };
  return new Proxy(db, {
    get(target, key) {
      if (key === 'prepare') return (query: string) => wrap(target.prepare(query), query);
      if (key === 'batch') {
        return <T>(statements: D1PreparedStatement[]) => {
          const unwrapped = statements.map((s) => real.get(s) ?? s);
          const send = () => target.batch<T>(unwrapped);
          const allReads = statements.every((s) => READ_STATEMENT.test(sqlOf.get(s) ?? ''));
          return allReads ? askOnceMore('d1', send, d1FailureMarks, wait) : send();
        };
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
    },
  });
}

// One retrying view of each env, for the isolate's life: a fresh copy per request would defeat every cache keyed by
// it. A view, not a copy: every other binding, a getter or one not enumerable included, is the env's own.
const retrying = new WeakMap<object, object>();

/** `env` with its D1 binding's reads asked once more; the same object for the same `env`. */
export function withReadRetry<E extends object>(env: E): E {
  const db = Reflect.get(env, 'DB') as D1Database | undefined;
  if (!db) return env;
  const known = retrying.get(env);
  if (known) return known as E;
  const DB = readRetryingD1(db);
  const view = new Proxy(env, {
    get: (target, key) => (key === 'DB' ? DB : Reflect.get(target, key, target)),
  });
  retrying.set(env, view);
  return view;
}
