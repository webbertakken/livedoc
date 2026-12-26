// The lint's cost (docs/specs/024-agents/diagram-lint.md, LN35). Timed as
// growth, not as a ceiling: coverage instrumentation on a CI runner makes an absolute CPU budget flake, a ratio
// does not. A tab of 300 boxes and 300 arrows costs about 10 ms here, under LINT_BUDGET_CPU_MS; four times the
// tab costs under eight times as much (the pair check is bounded by LINT_MAX_ARROWS).
import { describe, expect, it } from 'vitest';
import { cpuBudgetMs, cpuMsOf } from '@livedoc/vitest-config/cpu-time';
import type { Element } from '@livedoc/document';
import { arrow, box, lint, tabOf } from './fixtures/build';
import { formatLintReport } from './format';

// `n` boxes on a grid, each joined to its right and lower neighbours until `n` arrows are drawn.
function grid(n: number): Element[] {
  const side = Math.ceil(Math.sqrt(n));
  const els: Element[] = [];
  for (let i = 0; i < n; i++)
    els.push(box(`b${i}`, (i % side) * 220, Math.floor(i / side) * 140, { label: `Step ${i}` }));
  let drawn = 0;
  for (let i = 0; i < n && drawn < n; i++) {
    if ((i + 1) % side !== 0 && i + 1 < n) {
      const label = drawn % 5 === 0 ? { label: 'next' } : {};
      els.push(arrow(`r${i}`, `b${i}`, `b${i + 1}`, ['e', 'w'], label));
      drawn++;
    }
    if (i + side < n && drawn < n) {
      els.push(arrow(`d${i}`, `b${i}`, `b${i + side}`, ['s', 'n']));
      drawn++;
    }
  }
  return els;
}

// Four times the elements, under eight times the CPU.
const RATIO_CEILING = 8;

const fastest = (els: Element[]) =>
  Math.min(...[0, 1, 2].map(() => cpuMsOf(() => lint(tabOf(...els)))));

describe('performance', () => {
  it('grows with the tab, not faster: 75 to 300 boxes and arrows', { timeout: 30_000 }, () => {
    const small = fastest(grid(75));
    const large = fastest(grid(300));
    expect(grid(300).filter((el) => el.type === 'arrow')).toHaveLength(300);
    expect(large / small).toBeLessThan(RATIO_CEILING);
  });
});

// LN41: on a heap every pair is a finding, so a check has an end.
// Judged by CPU time where time is judged, so the wall clock of a busy machine is left out of it.
describe('a tab whose elements lie on one heap', { timeout: 30_000 }, () => {
  const N = 4000;
  const texts = Array.from({ length: N }, (_, i) => ({
    ...box(`t${i}`, 0, 0),
    type: 'text',
    label: 'same',
  })) as Element[];
  const heap = [
    ...Array.from({ length: N / 2 }, (_, i) => box(`b${i}`, i % 50, i % 40)),
    ...Array.from({ length: N / 2 }, (_, i) =>
      arrow(`a${i}`, `b${i}`, `b${(i + 1) % (N / 2)}`, ['e', 'w'], { label: 'next' }),
    ),
  ];
  const curved = [
    ...grid(600),
    ...Array.from({ length: 500 }, (_, i) =>
      arrow(`far${i}`, `b${i}`, `b${(i * 7919 + 250) % 500}`, ['e', 'w'], {
        label: 'far',
        arrowStyle: 'curved',
      }),
    ),
  ];

  it.each([
    ['texts', texts],
    ['joined boxes', heap],
    ['curved arrows', curved],
  ])('answers for %s in a moment, and says it stopped', (name, elements) => {
    let report = lint(tabOf(...elements));
    expect(cpuMsOf(() => (report = lint(tabOf(...elements))))).toBeLessThan(cpuBudgetMs(1500));
    expect(JSON.stringify(report).length).toBeLessThan(6_000_000);
    if (name === 'curved arrows') return;
    expect(report.skipped.rest).toBe(true);
    expect(formatLintReport(report)).toContain('… the rest of this tab was not checked');
  });

  it('does not count the crossings of a few arrows with thousands of bends between them', () => {
    // 25,200 runs, past LINT_MAX_RUNS; the time a test may take is no part of what this proves.
    const bends = Array.from({ length: 34 }, (_, i) => ({ dx: i % 7, dy: i % 5 }));
    const elements = [
      ...grid(100),
      ...Array.from({ length: 60 }, (_, i) =>
        arrow(`c${i}`, 'b0', `b${i + 1}`, ['e', 'w'], { arrowStyle: 'curved', curvePoints: bends }),
      ),
    ];
    expect(lint(tabOf(...elements)).skipped.crossings).toBe(true);
  });

  it('looks at a curve as a few stretches, not at each of its thousand pieces', () => {
    const bends = Array.from({ length: 100 }, (_, i) => ({
      dx: (i * 37) % 900,
      dy: (i * 53) % 700,
    }));
    const elements = [
      ...grid(40),
      ...Array.from({ length: 30 }, (_, i) =>
        arrow(`c${i}`, 'b0', `b${i + 1}`, ['e', 'w'], {
          label: 'next',
          arrowStyle: 'curved',
          curvePoints: bends,
        }),
      ),
    ];
    let report = lint(tabOf(...elements));
    expect(cpuMsOf(() => (report = lint(tabOf(...elements))))).toBeLessThan(cpuBudgetMs(250));
    // Thirty arrows in 36,000 pieces: past the crossings a lint counts, though they are few.
    expect(report.skipped.crossings).toBe(true);
  });
});
