// A drawing grows in step with what is on the tab (docs/specs/008-canvas/canvas-performance.md "A drawing grows in
// step with its tab"): four times the content is about four times the drawing, never sixteen.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { cpuBudgetMs, cpuMsOf } from '@livedoc/vitest-config/cpu-time';
import { renderElementsToSvg, type Element } from './index';

const FEW = 500;
const MANY = 2000;
// Four times the content is four times the drawing. The square would be sixteen.
const IN_STEP = 4.5;
// A line across a board four times as large is twice as long, so it really passes twice as many boxes.
const IN_STEP_ACROSS = 4 * 2;

const drawn = (elements: Element[]) => renderElementsToSvg({ id: 't', name: 'T', elements }).length;
const growth = (board: (pairs: number) => Element[]) => drawn(board(MANY)) / drawn(board(FEW));

const boxes = (n: number): Element[] => {
  const side = Math.ceil(Math.sqrt(n));
  return Array.from({ length: n }, (_, i) => ({
    id: `b${i}`,
    type: 'shape',
    shape: 'square',
    x: (i % side) * 160,
    y: Math.floor(i / side) * 120,
    width: 100,
    height: 60,
    label: 'x',
  })) as Element[];
};
const arrow = (i: number, from: number, to: number, o = {}) =>
  ({
    id: `a${i}`,
    type: 'arrow',
    from: { kind: 'pinned', elementId: `b${from}`, anchor: 'e' },
    to: { kind: 'pinned', elementId: `b${to}`, anchor: 'w' },
    arrowEnds: 'to',
    label: 'y',
    ...o,
  }) as Element;
const pairs = (n: number, to: (i: number) => number, o = {}) => [
  ...boxes(n),
  ...Array.from({ length: n }, (_, i) => arrow(i, i, to(i), o)),
];

describe('the size of a drawing', () => {
  beforeAll(() => {
    vi.spyOn(console, 'debug').mockImplementation(() => {});
  });

  it('grows in step with arrows between neighbours', () => {
    expect(growth((n) => pairs(n, (i) => (i + 1) % n))).toBeLessThan(IN_STEP);
  });

  it('grows in step with arrows that run between boxes all over the board', () => {
    expect(growth((n) => pairs(n, (i) => (i * 7919 + n / 2) % n))).toBeLessThan(IN_STEP_ACROSS);
  });

  it('grows in step with curved and angled arrows', () => {
    const across = (arrowStyle: string) => (n: number) =>
      pairs(n, (i) => (i * 7919 + n / 2) % n, { arrowStyle });
    expect(growth(across('curved'))).toBeLessThan(IN_STEP_ACROSS);
    expect(growth(across('angled'))).toBeLessThan(IN_STEP_ACROSS);
  });

  it('grows in step with arrows that all meet in one box', () => {
    expect(growth((n) => pairs(n, () => 0))).toBeLessThan(IN_STEP_ACROSS);
  });

  it('grows in step with boxes beside the lines rather than under them', () => {
    // Every box lies in the rectangle between each line's ends, and no line touches one.
    const board = (n: number) =>
      [
        ...boxes(n).map((b, i) => ({
          ...b,
          x: 400 + (i % 40) * 3,
          y: i % 50,
          width: 2,
          height: 1,
        })),
        ...Array.from({ length: n }, (_, i) => ({
          id: `a${i}`,
          type: 'arrow',
          from: { kind: 'free', x: 0, y: -200 },
          to: { kind: 'free', x: 300 + i / 10, y: 500 },
        })),
      ] as Element[];
    expect(growth(board)).toBeLessThan(IN_STEP);
  });

  it('takes work in step with the tab too: a label asks its neighbours, not every box', () => {
    const board = pairs(MANY, (i) => (i + 1) % MANY);
    const ms = Math.min(...Array.from({ length: 3 }, () => cpuMsOf(() => drawn([...board]))));
    expect(ms).toBeLessThan(cpuBudgetMs(400));
  });
});
