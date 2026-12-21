// @vitest-environment jsdom
// Ctrl+; Ctrl+Shift+; and Ctrl+Alt+Shift+; (keyboard-shortcuts.md "Format cells", D810): the date, the time, or both,
// on the spreadsheet's clock, formatted as such.
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeSheet, renderSheet, stubResizeObserver } from './sheet-ui-test-utils';
import type { SheetActions } from './useSheetActions';

beforeAll(stubResizeObserver);
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('typeNow', () => {
  it('writes the date, the time, or both, each in its format', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T18:00:00Z'));
    const h = await makeSheet({ rows: 4, cols: 2, cells: {} });
    let actions: SheetActions | null = null;
    renderSheet(h, (p) => {
      actions = p.actions;
      return null;
    });
    const at = (a1: string, what: 'date' | 'time' | 'datetime') => {
      act(() => h.select(a1));
      act(() => actions!.typeNow(what));
      return h.cell(a1)!;
    };
    const date = at('A1', 'date');
    const time = at('A2', 'time');
    const both = at('A3', 'datetime');
    expect(date.format?.nf).toBe('date');
    expect(time.format?.nf).toBe('time');
    expect(both.format?.nf).toBe('datetime');
    const n = (cell: typeof both) => (cell.input as { n: number }).n;
    expect(n(both)).toBeCloseTo(n(date) + n(time), 6);
    expect(Number.isInteger(n(date))).toBe(true);
  });
});
