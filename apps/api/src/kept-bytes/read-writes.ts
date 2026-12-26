// What a read writes by the way (docs/specs/016-platform/kept-bytes.md "What a read writes"): when somebody last looked,
// what they opened. It counts as any other row, so a guest's network is written down first, and only then: a read that
// writes nothing asks D1 for nothing more. A row there is no room for is left out, for reading always goes on.
import { storageFullReason } from './storage-full';

type Note = () => Promise<void>;

const WRITES = /^\s*(?:insert|update|delete|replace)\b/i;

const inner = new WeakMap<object, { statement: D1PreparedStatement; writes: boolean }>();

const nothing = (): D1Result =>
  ({ results: [], success: true, meta: { changes: 0, rows_written: 0 } }) as unknown as D1Result;

/** Runs a read's own write after the note; one that does not fit answers what a write that changed nothing would. */
async function asRoomAllows<T>(note: Note, write: () => Promise<T>, leftOut: () => T): Promise<T> {
  try {
    await note();
    return await write();
  } catch (error) {
    const reason = storageFullReason(error);
    if (reason === null) throw error;
    console.warn(`[kept-bytes] read_write_left_out reason=${reason}`);
    return leftOut();
  }
}

function noted(statement: D1PreparedStatement, writes: boolean, note: Note): D1PreparedStatement {
  const view = new Proxy(statement, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      const method = (value as (...args: unknown[]) => unknown).bind(target);
      if (key === 'bind')
        return (...values: unknown[]) => noted(target.bind(...values), writes, note);
      if (!writes) return method;
      const leftOut = key === 'first' ? null : key === 'raw' ? [] : nothing();
      return (...args: unknown[]) =>
        asRoomAllows(
          note,
          () => method(...args) as Promise<unknown>,
          () => leftOut,
        );
    },
  });
  inner.set(view, { statement, writes });
  return view;
}

function notedDatabase(db: D1Database, note: Note): D1Database {
  const batch = async (views: D1PreparedStatement[]): Promise<D1Result[]> => {
    const parts = views.map((view) => inner.get(view) ?? { statement: view, writes: true });
    const run = (some: typeof parts) => db.batch(some.map((part) => part.statement));
    if (!parts.some((part) => part.writes)) return run(parts);
    const whole = await asRoomAllows<D1Result[] | null>(
      note,
      () => run(parts),
      () => null,
    );
    if (whole) return whole;
    // Refused whole: what it reads is still answered.
    const reads = parts.filter((part) => !part.writes);
    const answers = reads.length > 0 ? await run(reads) : [];
    return parts.map((part) => (part.writes ? nothing() : answers[reads.indexOf(part)]!));
  };
  return new Proxy(db, {
    get(target, key) {
      if (key === 'prepare')
        return (query: string) => noted(target.prepare(query), WRITES.test(query), note);
      if (key === 'batch') return batch;
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
    },
  });
}

/** `env` for a request that reads: `note` runs once, before the first row it writes. */
export function withReadWrites<E extends { DB: D1Database }>(env: E, note: Note): E {
  // A host without a database has nothing to count.
  if (!Reflect.get(env, 'DB')) return env;
  let once: Promise<void> | null = null;
  const DB = notedDatabase(env.DB, () => (once ??= note()));
  return new Proxy(env, {
    get: (target, key) => (key === 'DB' ? DB : (Reflect.get(target, key, target) as unknown)),
  });
}
