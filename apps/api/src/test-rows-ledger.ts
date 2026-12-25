import type { Env } from './types';
import { EVERYONE, WrittenRowsLedger } from './written-rows/ledger';

// The counters of written rows for tests (docs/specs/016-platform/written-rows.md): the product's own Durable Object,
// one for each name, each on key-value storage of its own, bound to `env` as WRITTEN_ROWS_LEDGER.
//
// Not a `.test.ts` file, so vitest doesn't collect it as a suite.

export type TestRowLedgers = {
  of: (name: string) => WrittenRowsLedger;
  everyone: () => WrittenRowsLedger;
  /** The names asked so far, everyone's apart. */
  payers: () => string[];
  /** Rows a payer's counter holds as used today. */
  used: (payer: string) => number;
  /** How often a counter wrote to its storage, all together. */
  storageWrites: () => number;
  /** The background work the counters started. */
  settled: () => Promise<void>;
  /** A counter by this name loses its memory, as an evicted one does. */
  forget: (name: string) => void;
  offline: { all: boolean };
};

export function bindTestRowLedgers(env: Env): TestRowLedgers {
  const ledgers = new Map<string, WrittenRowsLedger>();
  const stores = new Map<string, Map<string, unknown>>();
  const work: Promise<unknown>[] = [];
  const offline = { all: false };
  let writes = 0;
  const of = (name: string): WrittenRowsLedger => {
    const known = ledgers.get(name);
    if (known) return known;
    const kept = stores.get(name) ?? new Map<string, unknown>();
    stores.set(name, kept);
    const kv = {
      get: (key: string) => structuredClone(kept.get(key)),
      put: (key: string, value: unknown) => {
        writes++;
        kept.set(key, structuredClone(value));
      },
    };
    const state = {
      storage: { kv },
      waitUntil: (promise: Promise<unknown>) => void work.push(promise),
    } as unknown as DurableObjectState;
    const ledger = new WrittenRowsLedger(state, env);
    ledgers.set(name, ledger);
    return ledger;
  };
  // As a stub: every call answers later, and structured clones cross.
  const stub = (name: string) =>
    new Proxy(
      {},
      {
        get: (_target, method) => {
          if (method === 'then') return undefined;
          return async (...args: unknown[]) => {
            if (offline.all) throw new Error('the counter cannot be reached');
            const ledger = of(name) as unknown as Record<string, (...a: unknown[]) => unknown>;
            return structuredClone(await ledger[method as string]!(...args));
          };
        },
      },
    );
  Object.defineProperty(env, 'WRITTEN_ROWS_LEDGER', {
    configurable: true,
    enumerable: false,
    value: { idFromName: (name: string) => name, get: stub },
  });
  return {
    of,
    everyone: () => of(EVERYONE),
    payers: () => [...stores.keys()].filter((name) => name !== EVERYONE),
    used: (payer) => of(payer).usedToday(),
    storageWrites: () => writes,
    settled: async () => {
      for (let done = 0; done < work.length;) {
        const from = done;
        done = work.length;
        await Promise.allSettled(work.slice(from));
      }
    },
    forget: (name) => void ledgers.delete(name),
    offline,
  };
}
