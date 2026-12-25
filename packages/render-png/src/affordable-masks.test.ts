import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cpuBudgetMs, cpuMsOf } from '@livedoc/vitest-config/cpu-time';
import { MASK_LAYER_PIXELS_MAX, withAffordableMasks } from './affordable-masks';

const line = (id: string, w: number, h: number) =>
  `<mask id="${id}"></mask><path d="M 0 0 L ${w} ${h}" fill="none" stroke="red" mask="url(#${id})"/>`;
const masked = (svg: string) => [...svg.matchAll(/mask="url\(#([^)]+)\)"/g)].map((m) => m[1]);

describe('withAffordableMasks', () => {
  beforeEach(() => void vi.spyOn(console, 'info').mockImplementation(() => {}));

  it('leaves an ordinary drawing as it is', () => {
    const svg = `<svg>${Array.from({ length: 40 }, (_, i) => line(`m${i}`, 400, 300)).join('')}</svg>`;
    expect(withAffordableMasks(svg, 1)).toBe(svg);
  });

  it('draws the longest lines whole once the budget is spent, and nothing else changes', () => {
    const svg = `<svg><path d="M 0 0 L 9 9"/>${line('long', 1000, 1000)}${line('short', 10, 10)}${line('longer', 2000, 1000)}</svg>`;
    const out = withAffordableMasks(svg, 1, 1_100_000);
    expect(masked(out)).toEqual(['long', 'short']);
    expect(out).toBe(svg.replace(' mask="url(#longer)"', ''));
  });

  it('counts pixels, so a drawing shown small keeps more', () => {
    const svg = line('m', 10_000, 10_000);
    expect(masked(withAffordableMasks(svg, 1))).toEqual([]);
    expect(masked(withAffordableMasks(svg, 0.1))).toEqual(['m']);
    expect(MASK_LAYER_PIXELS_MAX).toBeGreaterThan(1200 * 630);
  });

  it('keeps no more of many equal lines than it can pay for', () => {
    const svg = Array.from({ length: 300 }, (_, i) => line(`m${i}`, 1100, 600)).join('');
    expect(masked(withAffordableMasks(svg, 1))).toHaveLength(12);
  });

  it('counts a mask of no size too', () => {
    const svg = Array.from({ length: 3000 }, (_, i) => line(`m${i}`, 0, 0)).join('');
    expect(masked(withAffordableMasks(svg, 1, 4_000 * 10))).toHaveLength(10);
  });

  it('reads markup whose tags never end once, however many there are', () => {
    const svg = '<path d=""'.repeat(200_000);
    expect(cpuMsOf(() => withAffordableMasks(svg, 1, 0))).toBeLessThan(cpuBudgetMs(100));
  });

  it('reads a path with nothing in it', () => {
    expect(withAffordableMasks('<path d="" mask="url(#m)"/>', 1, 0)).toBe('<path d=""/>');
  });
});
