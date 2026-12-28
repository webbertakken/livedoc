import { apiWritesSoFar } from './api/write-signal';

// Collapse concurrent identical calls into a single in-flight
// promise. The wrapped function keeps its original signature; the
// `keyOf` function derives a string identity from its arguments
// so different argument shapes don't share entries (e.g. one
// ownerId never blocks a different ownerId's request).
//
// Why this exists: React Strict Mode dev double-invokes effects,
// and the editor / new / explorer routes each mount surfaces that
// kick off the same list / load endpoints on first paint. Without
// dedup a signed-in user opening a route produces 2 to 6
// concurrent fetches for the same data. With it, the second + nth
// callers receive the in-flight promise the first one started,
// and the entry self-cleans in a finally so the next round-trip
// is fresh.
//
// A call never joins a request asked before this page's last write landed: that answer may predate the write, and
// three documents moved together left the list on what the second one found. It asks again, and the older caller is
// handed the newer answer too, so whichever arrives last, nobody shows the older one.
//
// Only safe for endpoints whose response is purely a function of
// the arguments (idempotent GETs). Writes / mutations stay
// un-deduped to keep their semantics obvious.
//
// Backed by api-client's apiLoadTab / apiListDocuments /
// apiListSharedWith / apiListFolders. See lib/dedupe.test.ts for
// the contract.
export function dedupeInFlight<TArgs extends readonly unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  keyOf: (...args: TArgs) => string,
): (...args: TArgs) => Promise<TResult> {
  type Entry = { writes: number; request: Promise<TResult>; newer?: Promise<TResult> };
  const inFlight = new Map<string, Entry>();
  return (...args: TArgs): Promise<TResult> => {
    const key = keyOf(...args);
    const writes = apiWritesSoFar();
    const existing = inFlight.get(key);
    if (existing?.writes === writes) return existing.request;
    const ask = async (): Promise<TResult> => {
      try {
        const result = await fn(...args);
        return entry.newer ? await entry.newer.catch(() => result) : result;
      } finally {
        if (inFlight.get(key) === entry) inFlight.delete(key);
      }
    };
    // Listed before it is asked: a request that fails at once takes its own entry away.
    const entry = { writes } as Entry;
    inFlight.set(key, entry);
    entry.request = ask();
    if (existing) existing.newer = entry.request;
    return entry.request;
  };
}
