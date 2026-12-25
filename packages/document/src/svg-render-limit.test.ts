// A drawing has an end where its caller gives it one (docs/specs/006-document/document-snapshots.md "A drawing has an
// end"): it stops while it draws, not once it is done.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { cpuBudgetMs, cpuMsOf } from '@livedoc/vitest-config/cpu-time';
import { DrawingTooLargeError, renderElementsToSvg, type Element } from './index';

const LIMIT = 1_000_000;
const draw = (elements: unknown[], maxSize?: number) =>
  renderElementsToSvg({ id: 't', name: 'T', elements: elements as Element[] }, { maxSize });

const box = (i: number, over = {}) => ({
  id: `b${i}`,
  type: 'shape',
  shape: 'square',
  x: i * 160,
  y: 0,
  width: 100,
  height: 60,
  ...over,
});
// Every line passes every box, so the drawing is the square of what is stored.
const crossed = (n: number) => [
  ...Array.from({ length: n }, (_, i) => box(i)),
  ...Array.from({ length: n }, (_, i) => ({
    id: `a${i}`,
    type: 'arrow',
    from: { kind: 'free', x: -50, y: 30 + i / 1000 },
    to: { kind: 'free', x: n * 160, y: 30 },
  })),
];

describe('a drawing with an end', () => {
  beforeAll(() => {
    vi.spyOn(console, 'debug').mockImplementation(() => {});
  });

  it('is the same drawing when it stays inside', () => {
    const tab = crossed(20);
    expect(draw(tab, LIMIT)).toBe(draw(tab));
  });

  it('stops where many elements together pass it', () => {
    const tab = crossed(2000);
    const ms = cpuMsOf(() => expect(() => draw(tab, LIMIT)).toThrow(DrawingTooLargeError));
    expect(ms).toBeLessThan(cpuBudgetMs(400));
  });

  it('stops inside one element that passes it alone', () => {
    const tab = [box(0, { label: 'a\n'.repeat(400_000) })];
    const ms = cpuMsOf(() => expect(() => draw(tab, LIMIT)).toThrow(DrawingTooLargeError));
    expect(ms).toBeLessThan(cpuBudgetMs(400));
  });

  it('draws on as before once a drawing was stopped', () => {
    expect(() => draw(crossed(200), 10_000)).toThrow(DrawingTooLargeError);
    expect(draw(crossed(200)).length).toBeGreaterThan(LIMIT);
  });
});
