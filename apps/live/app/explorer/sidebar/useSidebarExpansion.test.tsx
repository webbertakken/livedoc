// @vitest-environment jsdom

// Sidebar expansion (docs/specs/013-workspace/explorer-structure.md#expansion).

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SelectedNode } from '../views';
import { LIBRARY_EXPAND_KEY, MY_DOCUMENTS_EXPAND_KEY } from './sidebar-structure';
import { EXPANDED_STORAGE_KEY, useSidebarExpansion } from './useSidebarExpansion';

beforeEach(() => localStorage.clear());

describe('useSidebarExpansion', () => {
  it('starts with every row closed', () => {
    const { result } = renderHook(() => useSidebarExpansion({ kind: 'timeline' }));
    expect(result.current.expanded.size).toBe(0);
  });

  it('keeps what the reader opened, in this browser', () => {
    const first = renderHook(() => useSidebarExpansion({ kind: 'timeline' }));
    act(() => first.result.current.toggleExpand(MY_DOCUMENTS_EXPAND_KEY));
    first.unmount();
    const again = renderHook(() => useSidebarExpansion({ kind: 'timeline' }));
    expect([...again.result.current.expanded]).toEqual([MY_DOCUMENTS_EXPAND_KEY]);
  });

  it('starts closed when what it kept cannot be read', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(EXPANDED_STORAGE_KEY, '{');
    const { result } = renderHook(() => useSidebarExpansion({ kind: 'timeline' }));
    expect(result.current.expanded.size).toBe(0);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('opens Library when a Library page becomes current', () => {
    const { result, rerender } = renderHook(
      ({ selected }: { selected: SelectedNode }) => useSidebarExpansion(selected),
      { initialProps: { selected: { kind: 'timeline' } as SelectedNode } },
    );
    rerender({ selected: { kind: 'gallery' } });
    expect(result.current.expanded.has(LIBRARY_EXPAND_KEY)).toBe(true);
  });

  it('lets the reader collapse Library while on a Library page', () => {
    const { result } = renderHook(() => useSidebarExpansion({ kind: 'themes' }));
    act(() => result.current.toggleExpand(LIBRARY_EXPAND_KEY));
    expect(result.current.expanded.has(LIBRARY_EXPAND_KEY)).toBe(false);
  });

  it('toggles any key, folder ids included', () => {
    const { result } = renderHook(() => useSidebarExpansion({ kind: 'timeline' }));
    act(() => result.current.toggleExpand('folder-1'));
    expect(result.current.expanded.has('folder-1')).toBe(true);
    act(() => result.current.toggleExpand('folder-1'));
    expect(result.current.expanded.has('folder-1')).toBe(false);
  });

  it('opens a row once, however often it is asked', () => {
    const { result } = renderHook(() => useSidebarExpansion({ kind: 'timeline' }));
    act(() => result.current.expand('folder-1'));
    act(() => result.current.expand('folder-1'));
    expect(result.current.expanded.has('folder-1')).toBe(true);
  });
});
