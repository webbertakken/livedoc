import type { Env } from './types';

// A D1 that does what it is asked and then loses the connection its answer was on, as docs.nu's did on 29 December
// 2026 (docs/specs/015-api/api.md "A write that is the same twice asks once more").
//
// Not a `.test.ts` file, so vitest doesn't collect it as a suite.

export const CONNECTION_LOST = 'D1_ERROR: Network connection lost.';

type Lost = {
  /** Each statement whose SQL matches, or each batch holding one, as often as it reached D1. */
  asked: string[];
};

type LosesAnswers = {
  /** How many answers are lost for one and the same SQL; the first alone unless told otherwise. */
  times?: number;
  /** How many are lost in all. */
  inAll?: number;
  /** Runs once an answer was lost, before anything is asked again. */
  afterLoss?: () => void;
};

/** Loses the answer to whatever matches `sql`, after D1 has done it. */
export function loseAnswers(
  env: Pick<Env, 'DB'>,
  sql: RegExp,
  { times = 1, inAll = Infinity, afterLoss }: LosesAnswers = {},
): Lost {
  const asked: string[] = [];
  const lost = new Map<string, number>();
  let lostInAll = 0;
  const sqlOf = new WeakMap<object, string>();

  const answered = async <T>(query: string, ask: () => Promise<T>): Promise<T> => {
    const answer = await ask();
    if (!sql.test(query)) return answer;
    asked.push(query);
    const before = lost.get(query) ?? 0;
    if (before >= times || lostInAll >= inAll) return answer;
    lostInAll++;
    lost.set(query, before + 1);
    afterLoss?.();
    throw new Error(CONNECTION_LOST);
  };

  const losing = (statement: D1PreparedStatement, query: string): D1PreparedStatement => {
    sqlOf.set(statement, query);
    const bind = (statement.bind as D1PreparedStatement['bind'] | undefined)?.bind(statement);
    if (bind) statement.bind = (...values: unknown[]) => losing(bind(...values), query);
    for (const name of ['first', 'all', 'raw', 'run'] as const) {
      const method = statement[name] as ((...args: unknown[]) => Promise<unknown>) | undefined;
      if (typeof method !== 'function') continue;
      Object.assign(statement, {
        [name]: (...args: unknown[]) => answered(query, () => method.apply(statement, args)),
      });
    }
    return statement;
  };

  const prepare = env.DB.prepare.bind(env.DB);
  const batch = env.DB.batch.bind(env.DB);
  env.DB.prepare = (query: string) => losing(prepare(query), query);
  env.DB.batch = <T>(statements: D1PreparedStatement[]) =>
    answered(statements.map((one) => sqlOf.get(one) ?? '').join('; '), () => batch<T>(statements));
  return { asked };
}
