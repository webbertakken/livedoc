import { describe, expect, it } from 'vitest';
import { evaluateBudget, type Gesture, type Measurement } from './budget';
import { budgetRound } from './budget-round';

// docs/specs/008-canvas/canvas-performance.md "Over time": Reflex knows a measurement by its group and
// its name, so these stay as they are for as long as the measurement does.

const still: Measurement = { tab: 'whiteboard', zoom: 'fit', gesture: 'idle', longestTaskMs: 0 };

/** Each of the gestures at both zooms, as a night measures them on one tab. */
function nightOf(tab: Measurement['tab']): Measurement[] {
  const gestures: Gesture[] = [
    ...(['idle', 'select', 'drag', 'deselect', 'marquee'] as const),
    ...(['stroke', 'hover', 'pan', 'zoom'] as const),
  ];
  return [
    { ...still, tab, gesture: 'open', openMs: 2429 },
    ...(['fit', '100%'] as const).flatMap((zoom) =>
      gestures.map((gesture) => ({
        ...still,
        tab,
        zoom,
        gesture,
        idleWorkMs: 1,
        medianFrameMs: 17,
      })),
    ),
  ];
}

describe('budgetRound', () => {
  it('gives each limit of a gesture a measurement of its own', () => {
    const drag = {
      ...still,
      gesture: 'drag',
      longestTaskMs: 58.2,
      medianFrameMs: 33.4,
    } as const;

    const { measurements } = budgetRound([drag], 13.6);

    expect(measurements).toEqual([
      expect.objectContaining({
        group: 'Dragging a shape',
        name: 'Whiteboard, whole board',
        is: 59,
        unit: 'ms',
        atMost: 50,
      }),
      expect.objectContaining({
        group: 'Dragging a shape',
        name: 'Whiteboard, whole board, each frame',
        is: 34,
        atMost: 33,
      }),
    ]);
  });

  it('says of a gesture without a long task that it is under the length of one', () => {
    const { measurements } = budgetRound([{ ...still, zoom: '100%', gesture: 'select' }], 13.6);

    expect(measurements).toEqual([
      expect.objectContaining({ name: 'Whiteboard at 100%', under: 50, atMost: 100 }),
    ]);
    expect(measurements[0]).not.toHaveProperty('is');
  });

  it('reads no work at rest as none, and not as under a task', () => {
    const { measurements } = budgetRound([{ ...still, idleWorkMs: 0 }], 13.6);

    expect(measurements).toEqual([expect.objectContaining({ group: 'At rest', is: 0 })]);
  });

  it('says how fast the machine is beside the one that the budget was set on', () => {
    expect(budgetRound([], 13.6).speed).toBe(1);
    expect(budgetRound([], 40.3).speed).toBe(0.34);
  });

  it('tells each measurement of a night under a name of its own', () => {
    const { measurements } = budgetRound([...nightOf('whiteboard'), ...nightOf('diagram')], 19.1);

    const names = measurements.map(({ group, name }) => `${group}: ${name}`);
    expect(names).toHaveLength(42);
    expect(new Set(names).size).toBe(42);
    expect(measurements.every(({ means, how }) => means && how)).toBe(true);
  });

  it('is over its budget wherever the table of the night says so', () => {
    const night = nightOf('diagram').map((m, i) => ({
      ...m,
      longestTaskMs: i % 2 ? 0 : 50 + i,
      medianFrameMs: 32.5 + i / 10,
    }));

    const { measurements } = budgetRound(night, 13.6);

    const over = measurements.filter((told) => 'is' in told && told.is > told.atMost);
    const missed = new Set(over.map(({ group, name }) => group + name.replace(', each frame', '')));
    expect(missed.size).toBe(evaluateBudget(night).filter(({ pass }) => !pass).length);
  });
});
