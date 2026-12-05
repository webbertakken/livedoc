// @vitest-environment jsdom
// A sheet tab's requests to the open sheet's panels (spreadsheet.md "Sheets in the sheet bar"): Protect Sheet and
// View Comments reach whichever listens, and the bar knows which are heard, to dim the rest (D809).
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createSheetTabChannel, useSheetTabHeard } from './sheet-tab-channel';

describe('the sheet tab channel', () => {
  it('hands each request to its listener, and nothing when none listens', () => {
    const channel = createSheetTabChannel();
    const protect = vi.fn();
    channel.open('view-comments', 't1');
    channel.listen('protect', protect);
    channel.open('protect', 't2');
    expect(protect).toHaveBeenCalledWith('t2');
    channel.listen('protect', null);
    channel.open('protect', 't3');
    expect(protect).toHaveBeenCalledTimes(1);
  });

  it('says which requests are heard, as listeners come and go', () => {
    const channel = createSheetTabChannel();
    const { result } = renderHook(() => useSheetTabHeard(channel, 'view-comments'));
    expect(result.current).toBe(false);
    act(() => channel.listen('view-comments', () => {}));
    expect(result.current).toBe(true);
    act(() => channel.listen('view-comments', null));
    expect(result.current).toBe(false);
  });

  it('hears nothing without a channel', () => {
    const { result } = renderHook(() => useSheetTabHeard(null, 'protect'));
    expect(result.current).toBe(false);
  });
});
