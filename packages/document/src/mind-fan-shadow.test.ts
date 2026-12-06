import { describe, expect, it } from 'vitest';
import { cpuBudgetMs, cpuMsOf } from '@livedoc/vitest-config/cpu-time';
import { clearingOf, rank, ranksOf, type Ranks } from './mind-fan-shadow';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle", the root's branches in two ranks.
// The numbers are the ones a ring of touching discs has, so each test states the rule it holds the model to.

const TAU = Math.PI * 2;
/** A root so small it never decides a distance. */
const POINT = 1e-6;
const equal = (count: number) => Array.from({ length: count }, () => 1);
const none = (count: number) => Array.from({ length: count }, () => false);
const everySecond = (count: number) => Array.from({ length: count }, (_, i) => i % 2 === 1);

const centreOf = (r: Ranks, i: number) => ({
  x: r.at[i]!.distance * Math.cos(r.at[i]!.turn),
  y: r.at[i]!.distance * Math.sin(r.at[i]!.turn),
});

/** How far the origin's line to hub `i` passes from the centre of hub `j`. */
function lineToCentre(r: Ranks, i: number, j: number) {
  const a = centreOf(r, i);
  const c = centreOf(r, j);
  const t = Math.max(0, Math.min(1, (c.x * a.x + c.y * a.y) / (a.x * a.x + a.y * a.y)));
  return Math.hypot(c.x - t * a.x, c.y - t * a.y);
}

describe('clearingOf', () => {
  it('is the ring of touching discs when the shadows fill the turn', () => {
    // Seven equal discs touch each other round a clearing of 1/sin(π/7) − 1.
    expect(clearingOf(equal(7), POINT)).toBeCloseTo(1 / Math.sin(Math.PI / 7) - 1, 9);
  });

  it('makes the shadows of unequal discs fill one turn exactly', () => {
    const reaches = [1, 2, 0.5, 3, 1.5, 1, 2.5];
    const h = clearingOf(reaches, POINT);
    const turn = reaches.reduce((s, p) => s + 2 * Math.asin(p / (h + p)), 0);
    expect(turn).toBeCloseTo(TAU, 9);
  });

  it('is the least the root allows when the shadows leave turn over', () => {
    expect(clearingOf(equal(3), 2)).toBe(2);
  });
});

describe('rank: every branch in front', () => {
  it('stands equal branches on the ring of touching discs, evenly round the turn', () => {
    const r = rank(equal(8), POINT, none(8));
    for (let i = 0; i < 8; i++) {
      expect(r.at[i]!.distance).toBeCloseTo(1 / Math.sin(Math.PI / 8), 6);
      expect(r.at[i]!.turn).toBeCloseTo(((i + 0.5) * TAU) / 8, 6);
    }
    expect(r.outer).toBeCloseTo(1 + 1 / Math.sin(Math.PI / 8), 6);
  });

  it('stands a bigger branch further out by exactly its extra reach', () => {
    const r = rank([1, 3, 1, 2, 1, 1, 2, 1], POINT, none(8));
    expect(r.at[1]!.distance - r.at[0]!.distance).toBeCloseTo(2, 9);
    expect(r.at[3]!.distance - r.at[0]!.distance).toBeCloseTo(1, 9);
  });

  it('sends a lone branch east: half a turn from the seam on the west side', () => {
    const r = rank([1], 0.5, [false]);
    expect(r.at[0]).toEqual({ distance: 1.5, turn: Math.PI });
  });

  it('shares the turn left over equally: two branches opposite, three a third of a turn apart', () => {
    const two = rank([1, 0.2], 3, none(2));
    expect(two.at[1]!.turn - two.at[0]!.turn).toBeCloseTo(Math.PI, 9);
    const three = rank([1, 1, 1], 3, none(3));
    expect(three.at.map((p) => p.turn)).toEqual([
      expect.closeTo(TAU / 6, 9),
      expect.closeTo(TAU / 2, 9),
      expect.closeTo((5 * TAU) / 6, 9),
    ]);
    // Each touches the root.
    for (const p of three.at) expect(p.distance).toBe(4);
  });
});

describe('rank: every second branch behind', () => {
  const r = rank(equal(12), POINT, everySecond(12));
  const tangent = 1 / Math.tan(Math.PI / 6);

  it('stands a back branch in the notch: the tangent length and √3 reaches out', () => {
    for (let i = 1; i < 12; i += 2)
      expect(r.at[i]!.distance).toBeCloseTo(tangent + Math.sqrt(3), 6);
    expect(r.outer).toBeCloseTo(tangent + Math.sqrt(3) + 1, 6);
  });

  it('stands a back branch on the seam, halfway between its two front neighbours', () => {
    for (let i = 1; i < 11; i += 2)
      expect(r.at[i]!.turn).toBeCloseTo((r.at[i - 1]!.turn + r.at[i + 1]!.turn) / 2, 9);
  });

  it('brings the front branches in: six shadows fill the turn, not twelve', () => {
    expect(r.clearing).toBeCloseTo(1 / Math.sin(Math.PI / 6) - 1, 6);
  });
});

describe('rank: the placement is valid, whatever the sizes', () => {
  // A small deterministic generator, so the maps are the same on every run.
  const generator = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const next = generator(11);
  const cases = Array.from({ length: 300 }, () => {
    const count = 1 + Math.floor(next() * 16);
    const reaches = Array.from({ length: count }, () => 0.2 + next() * next() * 6);
    const behind = none(count);
    for (let i = 0; i < count; i++) {
      const free = !behind[(i + count - 1) % count] && !behind[(i + 1) % count];
      behind[i] = count > 1 && free && next() < 0.5;
    }
    return { reaches, behind, least: 0.1 + next() * 2 };
  });

  it('keeps every two discs apart, and every disc clear of the root', () => {
    for (const { reaches, behind, least } of cases) {
      const r = rank(reaches, least, behind);
      if (!Number.isFinite(r.outer)) continue;
      for (let i = 0; i < reaches.length; i++) {
        expect(r.at[i]!.distance).toBeGreaterThanOrEqual(least + reaches[i]! - 1e-9);
        for (let j = i + 1; j < reaches.length; j++) {
          const a = centreOf(r, i);
          const b = centreOf(r, j);
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(
            reaches[i]! + reaches[j]! - 1e-6,
          );
        }
      }
    }
  });

  it('runs no line from the root through another disc', () => {
    for (const { reaches, behind, least } of cases) {
      const r = rank(reaches, least, behind);
      if (!Number.isFinite(r.outer)) continue;
      for (let i = 0; i < reaches.length; i++)
        for (let j = 0; j < reaches.length; j++)
          if (i !== j) expect(lineToCentre(r, i, j)).toBeGreaterThan(reaches[j]! - 1e-6);
    }
  });

  it('keeps the reading order: turns rise strictly, inside one turn, clear of the seam', () => {
    for (const { reaches, behind, least } of cases) {
      const r = rank(reaches, least, behind);
      if (!Number.isFinite(r.outer)) continue;
      expect(r.at[0]!.turn).toBeGreaterThan(1e-6);
      expect(r.at.at(-1)!.turn).toBeLessThan(TAU - 1e-6);
      for (let i = 1; i < reaches.length; i++)
        expect(r.at[i]!.turn).toBeGreaterThan(r.at[i - 1]!.turn);
    }
  });

  it('holds every disc inside the outer circle', () => {
    for (const { reaches, behind, least } of cases) {
      const r = rank(reaches, least, behind);
      for (let i = 0; i < reaches.length; i++)
        expect(r.at[i]!.distance + reaches[i]!).toBeLessThanOrEqual(r.outer + 1e-9);
    }
  });
});

describe('ranksOf: who stands behind follows from the sizes', () => {
  const backs = (r: Ranks) => r.behind.filter(Boolean).length;

  it('keeps up to nine equal branches in one ring, and folds ten or more into two ranks', () => {
    for (const count of [1, 2, 3, 5, 8, 9]) expect(backs(ranksOf(equal(count), POINT))).toBe(0);
    for (const count of [10, 12, 13, 16]) {
      expect(backs(ranksOf(equal(count), POINT))).toBe(Math.floor(count / 2));
    }
  });

  it('has the outer circle of the ring and of the two ranks, for equal branches', () => {
    expect(ranksOf(equal(8), POINT).outer).toBeCloseTo(1 + 1 / Math.sin(Math.PI / 8), 5);
    expect(ranksOf(equal(12), POINT).outer).toBeCloseTo(
      1 / Math.tan(Math.PI / 6) + Math.sqrt(3) + 1,
      5,
    );
    expect(ranksOf(equal(20), POINT).outer).toBeCloseTo(
      1 / Math.tan(Math.PI / 10) + Math.sqrt(3) + 1,
      5,
    );
  });

  it('never stands two back branches side by side', () => {
    const sizes = [3, 1, 1, 3, 1, 1, 3, 1, 1, 2, 5, 1, 1, 4];
    const r = ranksOf(sizes, 0.3);
    for (let i = 0; i < sizes.length; i++)
      expect(r.behind[i]! && r.behind[(i + 1) % sizes.length]!).toBe(false);
  });

  it('is no worse than one ring or any alternation, and is the best of every choice', () => {
    const sizes = [2, 1, 1, 2, 1, 1, 2, 1, 1];
    const best = ranksOf(sizes, 0.2);
    expect(best.outer).toBeLessThanOrEqual(rank(sizes, 0.2, none(9)).outer);
    // Every choice with no two neighbours behind, by brute force.
    let least = Infinity;
    for (let mask = 0; mask < 1 << 9; mask++) {
      const behind = sizes.map((_, i) => (mask & (1 << i)) !== 0);
      if (behind.some((b, i) => b && behind[(i + 1) % 9])) continue;
      least = Math.min(least, rank(sizes, 0.2, behind).outer);
    }
    expect(best.outer).toBeCloseTo(least, 9);
  });

  it('prefers the fewer back branches when the circle is the same', () => {
    // One big branch sets the circle either way; the small ones all touch the root.
    expect(backs(ranksOf([6, 0.2, 0.2, 0.2], 1))).toBe(0);
  });

  it('folds many branches of mixed sizes too, the small ones behind, and is quick about it', () => {
    const sizes = Array.from({ length: 40 }, (_, i) => 1 + ((i * 7) % 5) / 2);
    // CPU time, so a busy machine is no slower; x10 for CI and coverage.
    expect(cpuMsOf(() => ranksOf(sizes, 0.5))).toBeLessThan(cpuBudgetMs(150));
    const r = ranksOf(sizes, 0.5);
    expect(ranksOf(sizes, 0.5)).toEqual(r);
    expect(r.outer).toBeLessThan(rank(sizes, 0.5, none(40)).outer);
    for (let i = 0; i < 40; i++) expect(r.behind[i]! && r.behind[(i + 1) % 40]!).toBe(false);
    // A back branch hides behind its two front neighbours, so it is never the biggest of the three.
    for (let i = 0; i < 40; i++) {
      if (r.behind[i])
        expect(sizes[i]).toBeLessThanOrEqual(Math.max(sizes[(i + 39) % 40]!, sizes[(i + 1) % 40]!));
    }
  });

  it('tries every choice in good time for eighteen branches', () => {
    const sizes = Array.from({ length: 18 }, (_, i) => 1 + ((i * 5) % 7) / 3);
    // CPU time, so a busy machine is no slower; x10 for CI and coverage.
    expect(cpuMsOf(() => ranksOf(sizes, 0.5))).toBeLessThan(cpuBudgetMs(150));
  });
});
