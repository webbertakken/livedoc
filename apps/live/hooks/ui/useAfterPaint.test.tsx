// @vitest-environment jsdom

// docs/specs/008-canvas/canvas-performance.md "The Quick style panel arrives a frame after what it styles".

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAfterPaint } from './useAfterPaint';

const frame = () => act(() => void vi.advanceTimersToNextFrame());
// A timer set while the clock advances is due a millisecond on.
const taskAfterIt = () => act(() => void vi.advanceTimersByTime(1));

const mount = (wanted: boolean) =>
  renderHook(({ wanted }) => useAfterPaint(wanted), { initialProps: { wanted } });

describe('useAfterPaint', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('waits for the frame to paint before saying yes', () => {
    const { result, rerender } = mount(false);
    rerender({ wanted: true });
    expect(result.current).toBe(false);
    frame();
    expect(result.current).toBe(false);
    taskAfterIt();
    expect(result.current).toBe(true);
  });

  it('says no in the same render that stops wanting', () => {
    const { result, rerender } = mount(true);
    frame();
    taskAfterIt();
    rerender({ wanted: false });
    expect(result.current).toBe(false);
  });

  it('waits for a frame again after it stopped wanting', () => {
    const { result, rerender } = mount(true);
    frame();
    taskAfterIt();
    rerender({ wanted: false });
    rerender({ wanted: true });
    expect(result.current).toBe(false);
    frame();
    taskAfterIt();
    expect(result.current).toBe(true);
  });

  it('drops a wait that is no longer wanted', () => {
    const { result, rerender } = mount(true);
    frame();
    rerender({ wanted: false });
    taskAfterIt();
    expect(result.current).toBe(false);
  });
});
