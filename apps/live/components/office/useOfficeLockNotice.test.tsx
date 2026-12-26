// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import {
  LOCK_ARRIVED_NOTICE,
  LOCK_REFUSED_NOTICE,
  type OfficeLock,
} from '@/lib/office/office-lock';
import { LOCK_ARRIVED_MS, LOCK_RESEND_MS, useOfficeLockNotice } from './useOfficeLockNotice';

// docs/specs/006-document/locked-tabs.md "Somebody who is typing".
describe('useOfficeLockNotice', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const LOCK: OfficeLock = { unlock: null };
  const resend = vi.fn();
  let refuse: () => void;
  function Surface({ lock }: { lock: OfficeLock | null }) {
    const { notice, refused } = useOfficeLockNotice(lock, resend);
    refuse = refused;
    return notice;
  }

  it('says a lock that arrives, for a while, and nothing of one found on opening', () => {
    const { rerender, unmount } = render(<Surface lock={null} />);
    expect(screen.queryByRole('status')).toBeNull();
    rerender(<Surface lock={LOCK} />);
    expect(screen.getByRole('status').textContent).toBe(LOCK_ARRIVED_NOTICE);
    act(() => void vi.advanceTimersByTime(LOCK_ARRIVED_MS));
    expect(screen.queryByRole('status')).toBeNull();
    unmount();
    render(<Surface lock={LOCK} />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says a refused change until the unlock, which sends it', () => {
    resend.mockClear();
    const { rerender } = render(<Surface lock={LOCK} />);
    act(() => refuse());
    act(() => void vi.advanceTimersByTime(LOCK_ARRIVED_MS * 2));
    expect(screen.getByRole('status').textContent).toBe(LOCK_REFUSED_NOTICE);
    expect(resend).not.toHaveBeenCalled();
    rerender(<Surface lock={null} />);
    act(() => void vi.advanceTimersByTime(LOCK_RESEND_MS));
    expect(resend).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
