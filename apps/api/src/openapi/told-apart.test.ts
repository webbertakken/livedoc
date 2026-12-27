import { describe, expect, it } from 'vitest';
import { askEachToldApart, watchReads } from './told-apart';

// docs/specs/015-api/api-documentation.md "Drift test": the paths asked are all a dispatch can tell apart.
const P = 'param';
type Dispatch = (parts: string[]) => string;

const askedOf = async (dispatch: Dispatch, length: number, words: Map<number, string[]>) => {
  const asked: { path: readonly string[]; answer: string; reads: ReadonlySet<number> }[] = [];
  await askEachToldApart(
    Array.from({ length }, () => P),
    words,
    async (path) => {
      const reads = new Set<number>();
      const answer = dispatch(watchReads([...path], reads));
      asked.push({ path, answer, reads });
      return reads;
    },
  );
  return asked;
};

/** Every word at every position, crossed. */
const crossed = (length: number, words: Map<number, string[]>): string[][] =>
  Array.from({ length }).reduce<string[][]>(
    (paths, _, at) =>
      paths.flatMap((path) => [P, ...(words.get(at) ?? [])].map((word) => [...path, word])),
    [[]],
  );

const WORDS = new Map([
  [0, ['teams', 'books']],
  [1, ['stats']],
  [2, ['sheets', 'copy']],
  [3, ['cells', 'rows']],
  [4, ['undo']],
]);

const nested: Dispatch = (parts) => {
  if (parts[0] === 'teams') return parts[1] === 'stats' ? 'stats' : 'team';
  if (parts[0] !== 'books') return 'none';
  if (parts[2] === 'copy') return 'copy';
  if (parts[2] !== 'sheets') return 'none';
  return parts[4] === 'undo' && parts[3] === 'cells' ? 'undo' : 'sheet';
};

describe('the paths a dispatch tells apart', () => {
  it('answer for every crossing of the words, each asked once', async () => {
    const asked = await askedOf(nested, 5, WORDS);
    const all = crossed(5, WORDS);
    for (const path of all) {
      const alike = asked.filter(({ path: tried, reads }) =>
        [...reads].every((at) => tried[at] === path[at]),
      );
      expect(alike, path.join('/')).toHaveLength(1);
      expect(alike[0]!.answer).toBe(nested([...path]));
    }
    expect(asked.length).toBeLessThan(all.length / 10);
  });

  it('are one where nothing of the path is read', async () => {
    expect(await askedOf(() => 'same', 5, WORDS)).toHaveLength(1);
  });

  it('are all the crossings where everything is read', async () => {
    const asked = await askedOf((parts) => parts.join('/'), 5, WORDS);
    expect(asked.map(({ answer }) => answer).sort()).toEqual(
      crossed(5, WORDS)
        .map((path) => path.join('/'))
        .sort(),
    );
  });

  it('see a position read past the path’s end, and ask nothing there', async () => {
    const asked = await askedOf((parts) => (parts[4] === undefined ? 'short' : 'long'), 2, WORDS);
    expect(asked.map(({ answer }) => answer)).toEqual(['short']);
  });

  it('see a read by any array method', () => {
    const reads = new Set<number>();
    const watched = watchReads(['a', 'b', 'c'], reads);
    watched.slice(1);
    expect([...reads]).toEqual([1, 2]);
    watched.at(0);
    expect([...reads]).toEqual([1, 2, 0]);
  });
});
