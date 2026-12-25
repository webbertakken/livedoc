// Wrapping takes work in step with the words (docs/specs/008-canvas/canvas-performance.md "A drawing grows in step with
// its tab"): a label a hundred times as long as any honest one is a moment, not a minute.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { cpuBudgetMs, cpuMsOf } from '@livedoc/vitest-config/cpu-time';
import { layoutArrowLabels, wrapLabel, type Element } from './index';

const LONG = 400_000;
const measure = (s: string) => s.length * 8;

describe('wrapping a very long label', () => {
  beforeAll(() => {
    vi.spyOn(console, 'debug').mockImplementation(() => {});
  });

  it.each([
    ['plain letters', 'x'.repeat(LONG)],
    ['letters past ASCII', 'é'.repeat(LONG / 2)],
  ])('breaks one word of %s', (_, word) => {
    expect(cpuMsOf(() => wrapLabel(word, 100, measure, true))).toBeLessThan(cpuBudgetMs(400));
  });

  it('lays out an arrow label of many words, on its line and beside it', () => {
    const label = 'word '.repeat(LONG / 20);
    const wall = Array.from({ length: 20 }, (_, i) => ({
      id: `b${i}`,
      type: 'shape',
      shape: 'square',
      x: -400,
      y: i * 100 - 1000,
      width: 1000,
      height: 90,
    }));
    const arrow = (id: string, x: number) => ({
      id,
      type: 'arrow',
      from: { kind: 'free', x: 0, y: 0 },
      to: { kind: 'free', x, y: 0 },
      label,
    });
    const elements = [...wall, arrow('long', 150), arrow('short', 20)] as Element[];
    expect(cpuMsOf(() => layoutArrowLabels(elements))).toBeLessThan(cpuBudgetMs(400));
  });
});
