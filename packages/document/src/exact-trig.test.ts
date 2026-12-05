import { describe, expect, it } from 'vitest';
import { asin, atan, atan2, cos, hypot, sin } from './exact-trig';

// docs/specs/009-elements/mind-node.md "Round: a map that reads as a circle": the same layout in every engine, so the
// trigonometry it uses answers the same to the last bit everywhere.

describe('exact trig', () => {
  it('answers these exact values in every engine (pinned under bun and node alike)', () => {
    const pinned: Record<string, string> = {
      'sin(0.1)': '0.09983341664682815',
      'cos(0.1)': '0.9950041652780257',
      'sin(1)': '0.8414709848078965',
      'cos(1)': '0.5403023058681398',
      'sin(2.5)': '0.5984721441039564',
      'cos(2.5)': '-0.8011436155469337',
      'sin(-3.7)': '0.5298361409084934',
      'cos(-3.7)': '-0.848100031710408',
      'sin(10.25)': '-0.7346984304047954',
      'cos(10.25)': '-0.6783938504738454',
      'sin(100.3)': '-0.22891692244520673',
      'cos(100.3)': '0.9734459628650247',
      'atan2(3,-4)': '2.498091544796509',
      'atan2(-0.2,0.7)': '-0.2782996590051114',
      'asin(0.37)': '0.37900902069595077',
      'hypot(3.1,4.7)': '5.630275304103699',
    };
    const actual: Record<string, number> = {};
    for (const x of [0.1, 1, 2.5, -3.7, 10.25, 100.3]) {
      actual[`sin(${x})`] = sin(x);
      actual[`cos(${x})`] = cos(x);
    }
    actual['atan2(3,-4)'] = atan2(3, -4);
    actual['atan2(-0.2,0.7)'] = atan2(-0.2, 0.7);
    actual['asin(0.37)'] = asin(0.37);
    actual['hypot(3.1,4.7)'] = hypot(3.1, 4.7);
    for (const [k, v] of Object.entries(pinned)) expect(actual[k]).toBe(Number(v));
  });

  it('stays within a few parts in 10^16 of Math', () => {
    let worst = 0;
    for (let i = -2000; i <= 2000; i++) {
      const x = i * 0.0731;
      worst = Math.max(worst, Math.abs(sin(x) - Math.sin(x)), Math.abs(cos(x) - Math.cos(x)));
      const y = Math.sin(i) * 3;
      const z = Math.cos(i * 1.7) * 5;
      worst = Math.max(
        worst,
        Math.abs(atan2(y, z) - Math.atan2(y, z)),
        Math.abs(atan(y) - Math.atan(y)),
      );
    }
    for (let i = -100; i <= 100; i++)
      worst = Math.max(worst, Math.abs(asin(i / 100) - Math.asin(i / 100)));
    expect(worst).toBeLessThan(1e-15);
  });

  it('answers the edges: atan2 on an axis, asin a hair past one, atan far out', () => {
    expect(atan2(0, 0)).toBe(0);
    expect(atan2(1, 0)).toBeCloseTo(Math.PI / 2, 15);
    expect(atan2(-1, 0)).toBeCloseTo(-Math.PI / 2, 15);
    expect(atan2(0, -1)).toBeCloseTo(Math.PI, 15);
    expect(asin(1 + 1e-12)).toBeCloseTo(Math.PI / 2, 15);
    expect(atan(1e20)).toBeCloseTo(Math.PI / 2, 15);
    expect(Number.isNaN(atan2(NaN, 1))).toBe(true);
    expect(Number.isNaN(atan(NaN))).toBe(true);
  });
});
