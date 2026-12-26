// Every path a dispatch can tell apart, found by watching which parts of a path it reads
// (docs/specs/015-api/api-documentation.md "Drift test").
//
// A dispatch that never read a position answers alike whatever stands there. So a path is asked with a placeholder at
// every position, and only a position the dispatch read is asked again with each word it may hold there. What is left
// out answers as a path that was asked: the sweep finds what crossing every word at every position finds, and it grows
// with the routes, where the cross grows by multiplying.

/** Notes the positions of `parts` that are read, in the order of their first read. */
export function watchReads(parts: string[], reads: Set<number>): string[] {
  return new Proxy(parts, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads.add(Number(key));
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
}

/**
 * Asks `ask` for `path` and for every variant of it that may be answered otherwise. `ask` answers the positions it
 * read, in the order it read them; `words` are what a position may hold besides the placeholder there. `path` is
 * asked as it stands at the positions `settled`.
 */
export async function askEachToldApart(
  path: readonly string[],
  words: ReadonlyMap<number, Iterable<string>>,
  ask: (path: readonly string[]) => Promise<Iterable<number>>,
  settled: ReadonlySet<number> = new Set(),
): Promise<void> {
  const known = new Set(settled);
  for (const position of await ask(path)) {
    if (known.has(position) || position >= path.length) continue;
    known.add(position);
    for (const word of words.get(position) ?? []) {
      await askEachToldApart(path.with(position, word), words, ask, known);
    }
  }
}
