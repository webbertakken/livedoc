import { describe, expect, it } from 'vitest';
import { groupByTime, rowTime, startOfWeek, timeGroupOf, touchedLabel } from './time-groups';

// docs/specs/013-workspace/explorer-designs.md "Daybook": a day for two weeks, then a week, then a month.
const NOW = new Date(2026, 11, 24, 15, 30).getTime(); // a Thursday
const ago = (days: number, hour = 9) => new Date(2026, 11, 24 - days, hour).getTime();

describe('timeGroupOf', () => {
  it('names the last two weeks by day', () => {
    expect(timeGroupOf(ago(0), NOW)).toMatchObject({ kind: 'day', label: 'Today', date: '24 Dec' });
    expect(timeGroupOf(ago(1), NOW)).toMatchObject({ label: 'Yesterday', date: '23 Dec' });
    expect(timeGroupOf(ago(4), NOW)).toMatchObject({ label: 'Sunday', date: '20 Dec' });
    expect(timeGroupOf(ago(13), NOW)).toMatchObject({ kind: 'day', label: 'Friday' });
  });

  it('names older ones by the Monday of their week, then by their month', () => {
    expect(timeGroupOf(ago(14), NOW)).toMatchObject({ kind: 'week', label: 'Week of 7 Dec' });
    expect(timeGroupOf(ago(55), NOW).kind).toBe('week');
    expect(timeGroupOf(ago(56), NOW)).toMatchObject({ kind: 'month', label: 'October' });
    expect(timeGroupOf(new Date(2025, 4, 2).getTime(), NOW).label).toBe('May 2025');
  });

  it('files a clock ahead of this one under today', () => {
    expect(timeGroupOf(ago(-1), NOW).label).toBe('Today');
  });
});

describe('groupByTime', () => {
  it('cuts a newest-first list where the heading changes, losing none', () => {
    const docs = [0, 0, 1, 20, 21, 90].map((d, i) => ({ id: String(i), savedAt: ago(d, 12 - i) }));
    const groups = groupByTime(docs, NOW);
    expect(groups.map((g) => [g.label, g.items.length])).toEqual([
      ['Today', 2],
      ['Yesterday', 1],
      ['Week of 30 Nov', 2],
      ['September', 1],
    ]);
  });
});

describe('row times', () => {
  it('say what the heading does not', () => {
    expect(rowTime(ago(1, 9), 'day', NOW)).toBe('09:00');
    expect(rowTime(ago(20), 'week', NOW)).toBe('4 Dec');
    expect(rowTime(ago(0, 9), null, NOW)).toBe('09:00');
  });

  it('shorten as they age', () => {
    expect([0, 1, 3, 40, 400].map((d) => touchedLabel(ago(d), NOW))).toEqual([
      '09:00',
      'Yesterday',
      'Mon',
      '14 Nov',
      'Nov 2025',
    ]);
  });
});

describe('startOfWeek', () => {
  it('is Monday, a Sunday belonging to the week before', () => {
    expect(new Date(startOfWeek(ago(4))).getDate()).toBe(14);
    expect(new Date(startOfWeek(ago(3))).getDate()).toBe(21);
  });
});
