// A changeset takes work in step with its tab (docs/specs/016-platform/processor-time.md "What work may grow with"):
// five hundred operations on the largest tab, and one operation on a frame as large as anyone can store.
import { describe, expect, it } from 'vitest';
import { cpuBudgetMs, cpuMsOf } from '@livedoc/vitest-config/cpu-time';
import type { Element, Tab } from '@livedoc/document';
import { applyEditOperations } from './apply';
import { parseEditOperations } from './parse';

const shape = (id: string, over: object) =>
  ({ id, type: 'shape', shape: 'square', x: 0, y: 0, width: 100, height: 60, ...over }) as Element;

function apply(elements: Element[], lines: string[]) {
  const parsed = parseEditOperations(lines.join('\n'));
  if ('errors' in parsed) throw new Error(JSON.stringify(parsed.errors));
  const tab = { id: 't', name: 'T', elements } as Tab;
  let outcome = {} as ReturnType<typeof applyEditOperations>;
  const ms = cpuMsOf(() => (outcome = applyEditOperations(tab, parsed.operations)));
  expect('errors' in outcome ? outcome.errors : []).toEqual([]);
  return { ms, tab: (outcome as { tab: Tab }).tab };
}

const grid = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    shape(`b${i}`, { x: (i % 100) * 160, y: Math.floor(i / 100) * 120, label: `x${i}` }),
  );
const each = (line: (i: number) => string) => Array.from({ length: 500 }, (_, i) => line(i));

describe('the work of a changeset', () => {
  it('stays small when hundreds of boxes move among thousands of frames', () => {
    const frames = Array.from({ length: 4000 }, (_, i) =>
      shape(`f${i}`, { shape: 'frame', width: 20_000, height: 20_000 }),
    );
    const { ms } = apply(
      [...frames, ...grid(4000)],
      each((i) => `move b${i} by=5,5`),
    );
    expect(ms).toBeLessThan(cpuBudgetMs(2500));
  });

  it('stays small when hundreds of boxes are added to a full tab', () => {
    const { ms } = apply(
      grid(9000),
      each((i) => `add square id=z${i} label="new ${i}"`),
    );
    expect(ms).toBeLessThan(cpuBudgetMs(2500));
  });

  it('ends where a frame and the frame it lies in both grow for a new box', () => {
    const { tab } = apply(
      [
        shape('outer', { shape: 'frame', y: 200, width: 300, height: 300 }),
        shape('inner', { shape: 'frame', x: 50, y: 200, width: 250, height: 150 }),
        shape('b', { x: 50, y: 150, width: 200, height: 150 }),
      ],
      ['add square id=z label="next" right-of:b'],
    );
    const at = (id: string) =>
      tab.elements.find((el) => el.id === id) as { x: number; y: number; width: number };
    expect(at('z').x).toBeGreaterThanOrEqual(at('b').x + at('b').width);
    expect(at('inner').x + at('inner').width).toBeGreaterThan(at('z').x + at('z').width);
  });

  it('finds a free slot in a vast frame without trying every spot in it', () => {
    const vast = { width: 200_000, height: 200_000 };
    const { ms, tab } = apply(
      [
        shape('f', { ...vast, shape: 'frame' }),
        shape('full', { ...vast, height: vast.height - 400 }),
      ],
      ['add square id=z label="in" inside:f'],
    );
    expect(ms).toBeLessThan(cpuBudgetMs(200));
    const z = tab.elements.find((el) => el.id === 'z') as { y: number };
    expect(z.y).toBeGreaterThanOrEqual(vast.height - 400);
  });

  it('puts a box moved into a full frame clear of what the frame holds', () => {
    const { tab } = apply(
      [
        shape('f', { shape: 'frame', width: 300, height: 200 }),
        shape('full', { x: 10, y: 40, width: 280, height: 150 }),
        shape('b', { x: 900, y: 900 }),
      ],
      ['move b inside:f'],
    );
    const b = tab.elements.find((el) => el.id === 'b') as { y: number };
    expect(b.y).toBeGreaterThanOrEqual(190);
  });
});
