// The parts loaded on first use (lazy-part.tsx), and their prefetching (docs/specs/034-text-documents/performance.md
// "Loaded on first use"). Imports nothing, so a test's setup can prefetch them without bringing in what it mocks.

/** A part as prefetching sees it: its fetch (true once its code is here) and whether it is loaded. */
export type RegisteredPart = {
  readonly fetch: () => Promise<boolean>;
  readonly loaded: () => boolean;
};

// Every part made, in the order made: what prefetching walks.
const parts: RegisteredPart[] = [];

export function registerPart(part: RegisteredPart): void {
  parts.push(part);
}

/** Every part still missing, fetched at once. */
export async function prefetchParts(): Promise<void> {
  await Promise.all(parts.filter((p) => !p.loaded()).map((p) => p.fetch()));
}

/** Runs `run` when the browser is idle; a short wait where it cannot say (Safari has no `requestIdleCallback`). */
const whenIdle = (run: () => void): number =>
  typeof requestIdleCallback === 'function'
    ? requestIdleCallback(run, { timeout: 2_000 })
    : (setTimeout(run, 200) as unknown as number);

/**
 * The parts still missing fetched one after another, each when the browser is idle; the returned function stops it.
 * `idle` schedules a step (the browser's idle callback by default).
 */
export function prefetchPartsWhenIdle(idle: (run: () => void) => number = whenIdle): () => void {
  let stopped = false;
  const step = () => {
    if (stopped) return;
    const next = parts.find((p) => !p.loaded());
    if (!next) return;
    void next.fetch().then((ok) => {
      if (ok) idle(step);
    });
  };
  idle(step);
  return () => {
    stopped = true;
  };
}
