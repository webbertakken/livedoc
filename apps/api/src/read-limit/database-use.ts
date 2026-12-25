// What the shared database did for the request being answered (docs/specs/016-platform/read-limit.md "What a read
// costs"): how long it worked, from its own answer to each statement, and whether it refused one for being overloaded.
// The request carries this with it (AsyncLocalStorage), so a route or a query that comes later is counted without
// anybody thinking of it.
import { AsyncLocalStorage } from 'node:async_hooks';
import { isD1Overloaded } from '../safe-read-retry';

export type DatabaseUse = { ms: number; overloaded: boolean };

const uses = new AsyncLocalStorage<DatabaseUse>();

export const underDatabaseUse = <T>(use: DatabaseUse, work: () => T): T => uses.run(use, work);

async function noted<T extends D1Result | D1Result[]>(asked: Promise<T>): Promise<T> {
  const use = uses.getStore();
  try {
    const answer = await asked;
    if (use)
      for (const { meta } of [answer].flat())
        use.ms += (meta as Partial<D1Meta> | undefined)?.duration ?? 0;
    return answer;
  } catch (err) {
    if (use && isD1Overloaded(err)) use.overloaded = true;
    throw err;
  }
}

const passThrough = (target: object, key: string | symbol): unknown => {
  const value: unknown = Reflect.get(target, key, target);
  return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
};

function notedDatabase(db: D1Database): D1Database {
  const real = new WeakMap<object, D1PreparedStatement>();
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
    const all = () => noted(statement.all<Record<string, unknown>>());
    const wrapped = new Proxy(statement, {
      get(target, key) {
        if (key === 'bind') return (...values: unknown[]) => wrap(target.bind(...values));
        if (key === 'all') return all;
        if (key === 'run') return () => noted(target.run());
        // `first` answers no time, so it goes by `all`, which asks D1 the same.
        if (key === 'first')
          return async (column?: string) => {
            const row = (await all()).results[0] ?? null;
            return column === undefined || row === null ? row : (row[column] ?? null);
          };
        return passThrough(target, key);
      },
    });
    real.set(wrapped, statement);
    return wrapped;
  };
  return new Proxy(db, {
    get(target, key) {
      if (key === 'prepare') return (query: string) => wrap(target.prepare(query));
      if (key === 'batch')
        return (statements: D1PreparedStatement[]) =>
          noted(target.batch(statements.map((s) => real.get(s) ?? s)));
      return passThrough(target, key);
    },
  });
}

// One view of each env for the isolate's life, as safe-read-retry.ts keeps: caches are keyed by the env.
const views = new WeakMap<object, object>();

/** `env` with its database's use noted for whoever is being answered; the same object for the same `env`. */
export function withDatabaseUse<E extends object>(env: E): E {
  const db = Reflect.get(env, 'DB') as D1Database | undefined;
  if (!db) return env;
  const known = views.get(env);
  if (known) return known as E;
  const DB = notedDatabase(db);
  const view = new Proxy(env, {
    get: (target, key) => (key === 'DB' ? DB : Reflect.get(target, key, target)),
  });
  views.set(env, view);
  return view;
}
