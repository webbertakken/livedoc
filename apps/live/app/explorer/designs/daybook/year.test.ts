import { describe, expect, it } from 'vitest';
import { barShare, RIBBON_WEEKS, ribbonWeeks, weekIndexOf } from './year';

// docs/specs/013-workspace/explorer-designs.md "Daybook": a bar a week for a year, by hand and generated apart.
const NOW = new Date(2026, 11, 24, 15).getTime();
const on = (month: number, day: number, source: string | null = null) =>
  ({ savedAt: new Date(2026, month, day, 12).getTime(), source }) as never;

describe('ribbonWeeks', () => {
  it('counts each document in its week by whose hand made it', () => {
    const weeks = ribbonWeeks([on(11, 24), on(11, 21, 'mcp'), on(11, 20), on(0, 5)], NOW);
    expect(weeks).toHaveLength(RIBBON_WEEKS);
    expect(weeks[0]).toMatchObject({ byHand: 1, generated: 1 });
    expect(weeks[1]).toMatchObject({ byHand: 1, generated: 0 });
    expect(weeks.reduce((n, w) => n + w.byHand + w.generated, 0)).toBe(4);
  });

  it('starts every week on a Monday, across the clock changes', () => {
    expect(new Set(ribbonWeeks([], NOW).map((w) => new Date(w.from).getDay()))).toEqual(
      new Set([1]),
    );
  });

  it('names each month once, never one the year cuts off', () => {
    const months = ribbonWeeks([], NOW).flatMap((w) => w.month ?? []);
    expect(months).toHaveLength(12);
    expect(new Set(months).size).toBe(12);
    expect(months[0]).toBe('Dec');
  });
});

describe('where an instant stands', () => {
  it('is its week counted back, a clock ahead of this one at the top', () => {
    expect(weekIndexOf(NOW, NOW)).toBe(0);
    expect(weekIndexOf(NOW - 8 * 86_400_000, NOW)).toBe(1);
    expect(weekIndexOf(NOW + 30 * 86_400_000, NOW)).toBe(0);
  });
});

describe('barShare', () => {
  it('keeps small weeks visible beside a busy one', () => {
    expect(barShare(0, 0)).toBe(0);
    expect(barShare(100, 100)).toBe(1);
    expect(barShare(1, 100)).toBe(0.1);
  });
});
