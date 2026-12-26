// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { UNLOCK_SAVED_POLL_MS, useTabLock } from './useTabLock';

// docs/specs/006-document/locked-tabs.md "In the editor".
describe('useTabLock', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const open = (tabId: string, locked: boolean, unsaved: { now: boolean }) => {
    const asks = () => unsaved.now;
    return renderHook(
      (p: { tabId: string; locked: boolean }) => useTabLock(p.tabId, p.locked, asks),
      {
        initialProps: { tabId, locked },
      },
    );
  };
  const wait = () => act(() => void vi.advanceTimersByTime(UNLOCK_SAVED_POLL_MS));

  it('holds at once as the tab is locked', () => {
    const { result, rerender } = open('t', false, { now: false });
    expect(result.current).toBe(false);
    rerender({ tabId: 't', locked: true });
    expect(result.current).toBe(true);
  });

  it('lets go once the unlock is saved, not before', () => {
    const unsaved = { now: true };
    const { result, rerender } = open('t', true, unsaved);
    rerender({ tabId: 't', locked: false });
    wait();
    expect(result.current).toBe(true);
    unsaved.now = false;
    wait();
    expect(result.current).toBe(false);
  });

  it('holds no other tab', () => {
    const { result, rerender } = open('t', true, { now: true });
    rerender({ tabId: 'other', locked: false });
    expect(result.current).toBe(false);
  });
});
