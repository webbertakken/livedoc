// D1 as docs.nu uses it, every row it writes counted from its own answer (docs/specs/016-platform/written-rows.md
// "Counting"). The one binding every module writes through, so none of them counts and none can forget to.
import { currentTally } from './tally';

// A statement that may write; WITH may lead to either.
const MAY_WRITE = /^\s*(?:insert|update|delete|replace|with|create|drop|alter)\b/i;

const rowsOf = (result: D1Result | undefined): number => result?.meta?.rows_written ?? 0;

const noRows = (): D1Result =>
  ({ results: [], success: true, meta: { changes: 0, rows_written: 0 } }) as unknown as D1Result;

const real = new WeakMap<object, { statement: D1PreparedStatement; mayWrite: boolean }>();

function meteredStatement(statement: D1PreparedStatement, mayWrite: boolean): D1PreparedStatement {
  // `first` and `raw` answer no count, so a write asked that way goes by `all`, which does.
  const all = async (): Promise<D1Result<Record<string, unknown>>> => {
    const tally = currentTally();
    if (tally && (await tally.admit()) === 'skip') return noRows() as never;
    const result = await statement.all<Record<string, unknown>>();
    tally?.add(rowsOf(result));
    return result;
  };
  const metered = new Proxy(statement, {
    get(target, key) {
      if (key === 'bind')
        return (...values: unknown[]) => meteredStatement(target.bind(...values), mayWrite);
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      const method = (value as (...args: unknown[]) => unknown).bind(target);
      if (!mayWrite || !currentTally()) return method;
      if (key === 'all') return all;
      if (key === 'run')
        return async () => {
          const tally = currentTally();
          if (tally && (await tally.admit()) === 'skip') return noRows();
          const result = (await method()) as D1Result;
          tally?.add(rowsOf(result));
          return result;
        };
      if (key === 'first')
        return async (column?: string) => {
          const row = (await all()).results[0] ?? null;
          return column === undefined ? row : (row?.[column] ?? null);
        };
      if (key === 'raw')
        return async (options?: { columnNames?: boolean }) => {
          const { results } = await all();
          const rows = results.map((row) => Object.values(row));
          return options?.columnNames ? [Object.keys(results[0] ?? {}), ...rows] : rows;
        };
      return method;
    },
  });
  real.set(metered, { statement, mayWrite });
  return metered;
}

export function meteredD1(db: D1Database): D1Database {
  return new Proxy(db, {
    get(target, key) {
      if (key === 'prepare')
        return (query: string) => meteredStatement(target.prepare(query), MAY_WRITE.test(query));
      if (key === 'batch')
        return async (statements: D1PreparedStatement[]) => {
          const tally = currentTally();
          const writes = statements.some((s) => real.get(s)?.mayWrite ?? true);
          if (tally && writes && (await tally.admit()) === 'skip') return statements.map(noRows);
          const results = await target.batch(statements.map((s) => real.get(s)?.statement ?? s));
          if (writes) tally?.add(results.reduce((sum, result) => sum + rowsOf(result), 0));
          return results;
        };
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
    },
  });
}

const metered = new WeakMap<object, object>();

/** `env` with its D1 counted: the same view for the same `env`, as `withReadRetry` keeps one. */
export function withMeteredRows<E extends object>(env: E): E {
  const db = Reflect.get(env, 'DB') as D1Database | undefined;
  if (!db || !Reflect.get(env, 'WRITTEN_ROWS_LEDGER')) return env;
  const known = metered.get(env);
  if (known) return known as E;
  const DB = meteredD1(db);
  const view = new Proxy(env, {
    get: (target, key) => (key === 'DB' ? DB : Reflect.get(target, key, target)),
  });
  metered.set(env, view);
  return view;
}
