// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  commentsView,
  resetCommentsView,
  setCommentsView,
  useCommentsView,
} from './comments-view-pref';

afterEach(() => {
  localStorage.clear();
  resetCommentsView();
});

// docs/specs/029-sheets/review.md "In the grid", D802.
describe('View › Comments', () => {
  it('minimises until chosen, and keeps Hide in the browser', () => {
    const { result } = renderHook(() => useCommentsView());
    expect(result.current).toBe('minimise');
    act(() => setCommentsView('hide'));
    expect(result.current).toBe('hide');
    resetCommentsView();
    expect(commentsView()).toBe('hide');
    act(() => setCommentsView('minimise'));
    resetCommentsView();
    expect(commentsView()).toBe('minimise');
  });

  it('reads a stored word it does not know as Minimise', () => {
    localStorage.setItem('livedoc:sheet-comments-view', 'expanded');
    expect(commentsView()).toBe('minimise');
  });
});
