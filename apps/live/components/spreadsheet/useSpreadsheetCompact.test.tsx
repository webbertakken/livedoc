// @vitest-environment jsdom
// Hide the Menus in a spreadsheet (docs/specs/029-sheets/surface.md "Layout", D808): the person's own, kept in their
// browser, off at first; the chevron and both of Google's rows run it, counted before the change.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HIDE_THE_MENUS,
  SHOW_OR_HIDE_THE_MENUS,
  resetSpreadsheetCompact,
  useSpreadsheetCompact,
} from './useSpreadsheetCompact';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
import { track } from '@/lib/telemetry';

beforeEach(() => {
  localStorage.clear();
  resetSpreadsheetCompact();
  vi.mocked(track).mockClear();
});
afterEach(() => localStorage.clear());

describe('useSpreadsheetCompact', () => {
  it('starts with the menus shown, the chevron not pressed', () => {
    const { result } = renderHook(() => useSpreadsheetCompact());
    expect(result.current.compact).toBe(false);
    expect(result.current.actions[HIDE_THE_MENUS]!.checked).toBe(false);
  });

  it('hides and shows the menus, kept in the browser, counted first', () => {
    const { result } = renderHook(() => useSpreadsheetCompact());
    act(() => result.current.actions[HIDE_THE_MENUS]!.run());
    expect(result.current.compact).toBe(true);
    expect(result.current.actions[HIDE_THE_MENUS]!.checked).toBe(true);
    expect(track).toHaveBeenCalledWith('UI', 'Toggled', 'SpreadsheetCompact');
    resetSpreadsheetCompact();
    const again = renderHook(() => useSpreadsheetCompact());
    expect(again.result.current.compact).toBe(true);
    act(() => again.result.current.actions[SHOW_OR_HIDE_THE_MENUS]!.run());
    expect(again.result.current.compact).toBe(false);
  });
});
