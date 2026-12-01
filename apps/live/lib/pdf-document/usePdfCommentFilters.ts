'use client';

// A PDF's comments panel's filters (docs/specs/035-pdf-documents/comments.md "The comments panel"): whose and which,
// the search, Author, Kind, Colour and Pages, and the sort, held while the PDF is open so they last while the panel
// closes and opens again; Clear all (⌘8) puts every filter and the search back, the sort staying. Each is counted
// ("Telemetry and observability"), never the words searched for.
import { useCallback, useMemo, useState } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { ReviewFilters } from '@/lib/office/review/comment-filters';
import { REVIEW_SORT_WORDS, ReviewRefine } from '@/lib/office/review/comment-refine';
import { track } from '@/lib/telemetry';
import { debugLog } from '@/lib/debug-log';
import { CLEAR_COMMENT_FILTERS } from './pdf-shortcuts';

const FILTER_NAMES = {
  author: 'Author',
  kind: 'Kind',
  colour: 'Colour',
} as const;

/** What a change of the refining is counted as: the search begun, a filter set, the sort changed. */
function countChange(was: ReviewRefine, next: ReviewRefine): void {
  if (was.search.trim() === '' && next.search.trim() !== '') track('Comment', 'Searched', 'Pdf');
  for (const facet of ['author', 'kind', 'colour'] as const)
    if (next[facet] !== null && next[facet] !== was[facet])
      track('Comment', 'Changed', `PdfFilter.${FILTER_NAMES[facet]}`);
  if ((next.from !== was.from && next.from !== null) || (next.to !== was.to && next.to !== null))
    track('Comment', 'Changed', 'PdfFilter.Pages');
  if (next.sort !== was.sort)
    track('Comment', 'Changed', `PdfSort.${REVIEW_SORT_WORDS[next.sort]}`);
}

export function usePdfCommentFilters() {
  const [filters, setFilters] = useState<ReviewFilters>(ReviewFilters.initial);
  const [refine, setRefineState] = useState<ReviewRefine>(ReviewRefine.initial);

  const setRefine = useCallback(
    (next: ReviewRefine) => {
      countChange(refine, next);
      setRefineState(next);
    },
    [refine],
  );

  const narrowed =
    filters.who !== 'all' ||
    filters.state !== 'all' ||
    filters.group !== null ||
    ReviewRefine.isNarrowed(refine);

  const clearAll = useCallback(() => {
    setFilters(ReviewFilters.initial);
    setRefineState(ReviewRefine.cleared(refine));
    track('Comment', 'Cleared', 'PdfFilters');
    debugLog('[office] comments filters cleared');
  }, [refine]);

  const actions: OfficeActions = useMemo(
    () => ({ [CLEAR_COMMENT_FILTERS]: { run: clearAll, disabled: !narrowed } }),
    [clearAll, narrowed],
  );

  return { filters, setFilters, refine, setRefine, clearAll, actions, narrowed };
}

export type PdfCommentFiltersState = ReturnType<typeof usePdfCommentFilters>;
