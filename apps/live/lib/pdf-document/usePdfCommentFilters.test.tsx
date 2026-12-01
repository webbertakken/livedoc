// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "The comments panel" (the filters last while the PDF is open; Clear all, ⌘8,
// puts them back, the sort staying) and "Telemetry and observability" (searched, a filter set, the sort, cleared).
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReviewFilters } from '@/lib/office/review/comment-filters';
import { ReviewRefine } from '@/lib/office/review/comment-refine';
import { track } from '@/lib/telemetry';
import { CLEAR_COMMENT_FILTERS } from './pdf-shortcuts';
import { usePdfCommentFilters } from './usePdfCommentFilters';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

beforeEach(() => vi.mocked(track).mockClear());

const tracked = () => vi.mocked(track).mock.calls.map((call) => call.join(' · '));

describe('usePdfCommentFilters', () => {
  it('starts with every thread shown, sorted by page, and ⌘8 with nothing to clear', () => {
    const { result } = renderHook(() => usePdfCommentFilters());
    expect(result.current.filters).toEqual(ReviewFilters.initial);
    expect(result.current.refine).toEqual(ReviewRefine.initial);
    expect(result.current.actions[CLEAR_COMMENT_FILTERS]?.disabled).toBe(true);
  });

  it('counts a search begun, each filter set and the sort, never a filter put back', () => {
    const { result } = renderHook(() => usePdfCommentFilters());
    const set = (over: Partial<ReviewRefine>) =>
      act(() => result.current.setRefine({ ...result.current.refine, ...over }));
    set({ search: 'w' });
    set({ search: 'wh' });
    set({ author: 'a', kind: 'Note', colour: 'Red' });
    set({ from: 2 });
    set({ to: 3 });
    set({ kind: null, from: null });
    set({ sort: 'date' });
    expect(tracked()).toEqual([
      'Comment · Searched · Pdf',
      'Comment · Changed · PdfFilter.Author',
      'Comment · Changed · PdfFilter.Kind',
      'Comment · Changed · PdfFilter.Colour',
      'Comment · Changed · PdfFilter.Pages',
      'Comment · Changed · PdfFilter.Pages',
      'Comment · Changed · PdfSort.Date',
    ]);
  });

  it('clears every filter and the search by ⌘8, the sort staying', () => {
    const { result } = renderHook(() => usePdfCommentFilters());
    act(() => result.current.setFilters({ ...ReviewFilters.initial, state: 'open' }));
    act(() =>
      result.current.setRefine({ ...ReviewRefine.initial, search: 'x', author: 'a', sort: 'kind' }),
    );
    const clear = result.current.actions[CLEAR_COMMENT_FILTERS]!;
    expect(clear.disabled).toBe(false);
    vi.mocked(track).mockClear();
    act(() => clear.run());
    expect(result.current.filters).toEqual(ReviewFilters.initial);
    expect(result.current.refine).toEqual({ ...ReviewRefine.initial, sort: 'kind' });
    expect(tracked()).toEqual(['Comment · Cleared · PdfFilters']);
    expect(result.current.actions[CLEAR_COMMENT_FILTERS]?.disabled).toBe(true);
  });

  it('has something to clear where whose or which narrows alone', () => {
    const { result } = renderHook(() => usePdfCommentFilters());
    act(() => result.current.setFilters({ ...ReviewFilters.initial, group: 'g' }));
    expect(result.current.actions[CLEAR_COMMENT_FILTERS]?.disabled).toBe(false);
  });
});
