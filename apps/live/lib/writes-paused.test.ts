import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  areWritesHeld,
  noteWritesPaused,
  noteWritesTaken,
  PAUSE_RETRY_MAX_MS,
  subscribeWritesPaused,
  writesHeldForMs,
  writesPausedUntil,
} from './writes-paused';

// docs/specs/016-platform/written-rows.md "What a person reads".

const NOW = Date.UTC(2026, 11, 24, 20);
const HOUR = 3_600_000;

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  noteWritesTaken();
  vi.useRealTimers();
});

describe('a pause of saving', () => {
  it('holds changes and says until when', () => {
    noteWritesPaused(NOW + 4 * HOUR);
    expect(areWritesHeld()).toBe(true);
    expect(writesPausedUntil()).toBe(NOW + 4 * HOUR);
  });

  it('is tried again every few minutes, and still said', () => {
    const heard = vi.fn();
    const stop = subscribeWritesPaused(heard);
    noteWritesPaused(NOW + 4 * HOUR);
    expect(writesHeldForMs()).toBe(PAUSE_RETRY_MAX_MS);

    vi.advanceTimersByTime(PAUSE_RETRY_MAX_MS);

    expect(areWritesHeld()).toBe(false);
    expect(writesPausedUntil()).toBe(NOW + 4 * HOUR);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
  });

  it('is over once the server takes a change, or at its end', () => {
    noteWritesPaused(NOW + 4 * HOUR);
    noteWritesTaken();
    expect([areWritesHeld(), writesPausedUntil()]).toEqual([false, null]);

    noteWritesPaused(NOW + 4 * HOUR);
    vi.advanceTimersByTime(4 * HOUR);
    expect([areWritesHeld(), writesPausedUntil()]).toEqual([false, null]);
    vi.setSystemTime(NOW);

    noteWritesPaused(NOW + 3 * 60_000, () => 0.5);
    vi.advanceTimersByTime(3 * 60_000 + 30_000);
    expect([areWritesHeld(), writesPausedUntil()]).toEqual([false, null]);
  });

  it('is not said when it is only a moment', () => {
    noteWritesPaused(NOW + 30_000, () => 0);
    expect([areWritesHeld(), writesPausedUntil()]).toEqual([true, null]);
    vi.advanceTimersByTime(30_000);
    expect(areWritesHeld()).toBe(false);
  });

  it('is none when its end has passed', () => {
    noteWritesPaused(NOW - 1);
    expect(areWritesHeld()).toBe(false);
  });
});
